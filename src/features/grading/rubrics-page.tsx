import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import {
  Check,
  ClipboardCheck,
  ClipboardCopy,
  CopyPlus,
  FileDown,
  FileUp,
  LayoutTemplate,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import { confirmAction, inDesktop } from "@/lib/tauri";
import { describeGradingError } from "./job-status";
import { safeFileName } from "./result-view";
import { type Rubric, rubricMax } from "./rubric";
import { rubricFromSheets, rubricSheets, rubricText } from "./rubric-file";
import { ErrorAlert, fileStem } from "./rubric-section";
import { useGrading } from "./session";
import { TEMPLATE_IDS, templateInfo, templateRubric } from "./templates";

type ErrorInfo = { message: string; detail?: string } | null;

/** Saved rubrics: use one for grading, take it to another laptop, or delete it. */
export function RubricsPage({ onUse }: { onUse: () => void }) {
  const { t, i18n } = useTranslation();
  const { setRubric, update, job } = useGrading();
  const [rubrics, setRubrics] = useState<Rubric[] | null>(null);
  const [error, setError] = useState<ErrorInfo>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const desktop = inDesktop();

  const load = useCallback(async () => setRubrics(await api.rubricsList<Rubric>()), []);
  useEffect(() => {
    void load();
  }, [load]);

  async function attempt(work: () => Promise<void>) {
    setError(null);
    setNotice(null);
    try {
      await work();
    } catch (e) {
      setError(describeGradingError(t, e));
    }
  }

  async function remove(r: Rubric) {
    if (
      !(await confirmAction(t("rubrics.deleteConfirm", { name: r.name || t("rubric.untitled") })))
    )
      return;
    await api.rubricDelete(r.id);
    await load();
  }

  const importFile = () =>
    attempt(async () => {
      const picked = await openDialog({
        multiple: false,
        filters: [{ name: "Excel", extensions: ["xlsx", "xls", "ods"] }],
      });
      if (typeof picked !== "string") return;
      const rubric = rubricFromSheets(await api.sheetRows(picked), fileStem(picked));
      if (!rubric) {
        setError({ message: t("rubrics.notRubricFile") });
        return;
      }
      await api.rubricSave(rubric);
      await load();
      setNotice(t("rubrics.imported", { name: rubric.name || t("rubric.untitled") }));
    });

  const exportFile = (r: Rubric) =>
    attempt(async () => {
      const path = await saveDialog({
        defaultPath: `${safeFileName(r.name || t("rubric.untitled"))}.xlsx`,
        filters: [{ name: "Excel", extensions: ["xlsx"] }],
      });
      if (!path) return;
      await api.exportXlsx(path, rubricSheets(t, r));
      setNotice(t("rubrics.exported", { path }));
    });

  async function copy(r: Rubric) {
    await navigator.clipboard.writeText(rubricText(t, r));
    setCopied(r.id);
    setTimeout(() => setCopied((c) => (c === r.id ? null : c)), 2000);
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="font-semibold text-2xl">{t("rubrics.title")}</h2>
        <p className="text-muted-foreground">{t("rubrics.desc")}</p>
      </div>
      {desktop && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => void importFile()}>
              <FileUp />
              {t("rubrics.import")}
            </Button>
            <Button
              variant="ghost"
              onClick={() =>
                document.getElementById("rubric-templates")?.scrollIntoView({ behavior: "smooth" })
              }
            >
              <LayoutTemplate />
              {t("templates.title")}
            </Button>
          </div>
          <p className="text-muted-foreground text-sm">{t("rubrics.importDesc")}</p>
        </div>
      )}
      {notice && (
        <Alert>
          <AlertDescription className="break-all">{notice}</AlertDescription>
        </Alert>
      )}
      <ErrorAlert error={error} />
      {rubrics?.length === 0 && <p className="text-muted-foreground">{t("rubrics.empty")}</p>}
      {rubrics?.map((r) => (
        <Card key={r.id}>
          <CardHeader>
            <CardTitle>{r.name || t("rubric.untitled")}</CardTitle>
            <CardDescription>
              {t("rubric.summary", { count: r.criteria.length, max: rubricMax(r) })}
              {r.savedAt &&
                ` · ${t("rubrics.savedAt", {
                  date: new Date(r.savedAt).toLocaleDateString(i18n.language, {
                    dateStyle: "medium",
                  }),
                })}`}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {r.question && <p className="line-clamp-2 text-sm">{r.question}</p>}
            <ul className="flex flex-wrap gap-2 text-muted-foreground text-xs">
              {r.criteria.map((c) => (
                <li key={c.id} className="rounded-full border px-2 py-0.5">
                  {c.name}
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={job !== null}
                onClick={() => {
                  update({ mode: "rubric" });
                  setRubric(r, true);
                  onUse();
                }}
              >
                <ClipboardCheck />
                {t("rubrics.use")}
              </Button>
              {desktop && (
                <Button variant="outline" onClick={() => void exportFile(r)}>
                  <FileDown />
                  {t("rubrics.export")}
                </Button>
              )}
              <Button variant="outline" onClick={() => void copy(r)}>
                {copied === r.id ? <Check /> : <ClipboardCopy />}
                {copied === r.id ? t("common.copied") : t("rubrics.copy")}
              </Button>
              <Button variant="ghost" onClick={() => void remove(r)}>
                <Trash2 />
                {t("rubrics.delete")}
              </Button>
            </div>
          </CardContent>
        </Card>
      ))}

      <section id="rubric-templates" className="flex scroll-mt-6 flex-col gap-3">
        <div>
          <h3 className="font-semibold text-lg">{t("templates.title")}</h3>
          <p className="text-muted-foreground text-sm">{t("templates.desc")}</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {TEMPLATE_IDS.map((id) => {
            const info = templateInfo(id, i18n.language);
            return (
              <Card key={id}>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <LayoutTemplate className="size-4" aria-hidden />
                    {info.name}
                  </CardTitle>
                  <CardDescription>{info.summary}</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    disabled={job !== null}
                    onClick={() => {
                      update({ mode: "rubric" });
                      setRubric(templateRubric(id, i18n.language));
                      onUse();
                    }}
                  >
                    <ClipboardCheck />
                    {t("templates.use")}
                  </Button>
                  {desktop && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        void attempt(async () => {
                          await api.rubricSave(templateRubric(id, i18n.language));
                          await load();
                          setNotice(t("templates.copied", { name: info.name }));
                        })
                      }
                    >
                      <CopyPlus />
                      {t("templates.copy")}
                    </Button>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>
    </div>
  );
}
