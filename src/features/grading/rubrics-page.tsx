import { ClipboardCheck, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import { type Rubric, rubricMax } from "./rubric";
import { useGrading } from "./session";

/** Saved rubrics: use one for grading, or delete it. */
export function RubricsPage({ onUse }: { onUse: () => void }) {
  const { t, i18n } = useTranslation();
  const { setRubric, update, job } = useGrading();
  const [rubrics, setRubrics] = useState<Rubric[] | null>(null);

  const load = useCallback(async () => setRubrics(await api.rubricsList<Rubric>()), []);
  useEffect(() => {
    void load();
  }, [load]);

  async function remove(r: Rubric) {
    if (!window.confirm(t("rubrics.deleteConfirm", { name: r.name || t("rubric.untitled") })))
      return;
    await api.rubricDelete(r.id);
    await load();
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="font-semibold text-2xl">{t("rubrics.title")}</h2>
        <p className="text-muted-foreground">{t("rubrics.desc")}</p>
      </div>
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
            <div className="flex gap-2">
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
              <Button variant="ghost" onClick={() => void remove(r)}>
                <Trash2 />
                {t("rubrics.delete")}
              </Button>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
