import { save as saveDialog } from "@tauri-apps/plugin-dialog";
import {
  Calculator,
  Check,
  ClipboardCopy,
  FileSpreadsheet,
  Files,
  FileUp,
  Plus,
  Trash2,
  Users,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { describeGradingError } from "@/features/grading/job-status";
import { safeFileName } from "@/features/grading/result-view";
import { criterionMax } from "@/features/grading/rubric";
import { ErrorAlert } from "@/features/grading/rubric-section";
import { api } from "@/lib/api";
import { useAppState } from "@/lib/app-state";
import { confirmAction } from "@/lib/tauri";
import { cn } from "@/lib/utils";
import { AddAnswer } from "./add-answer";
import { suggestionsText, taskSheets } from "./export";
import { FeedbackPdfButtons } from "./feedback-pdf-buttons";
import { FileImportPanel } from "./file-import-panel";
import { FinalScorePanel } from "./final-score";
import { ImportPanel, SaveClassForm } from "./import-panel";
import { useQueue } from "./queue";
import { QueueBar } from "./queue-bar";
import { useTasks } from "./store";
import { StatusBadge } from "./student-status";
import { gradeFor, scoreTotal, studentStatus, studentsFromClass, type Task } from "./task";

type Panel = "add" | "import" | "files" | "formula" | "class" | null;
type Filter = "all" | "needsCheck" | "pending";

/** The class: add answers, grade them all, and see everyone's scores. */
export function StudentsView({
  task,
  onOpen,
}: {
  task: Task;
  /** Opens a student; `order` is the list as shown, for previous and next. */
  onOpen: (studentId: string, order: string[]) => void;
}) {
  const { t } = useTranslation();
  const { update, classes } = useTasks();
  const { running } = useQueue();
  const [panel, setPanel] = useState<Panel>(task.students.length ? null : "import");
  const [filter, setFilter] = useState<Filter>("all");
  const criteria = task.rubric?.criteria ?? [];
  const busyHere = running?.taskId === task.id;

  const statuses = new Map(task.students.map((s) => [s.id, studentStatus(task, s)]));
  const toCheck = (st?: string) => st === "needsCheck" || st === "readCheck";
  const needsCheck = task.students.filter((s) => toCheck(statuses.get(s.id))).length;
  const notGraded = (st?: string) =>
    st === "pending" || st === "empty" || st === "tooLong" || st === "toRead";
  const pending = task.students.filter((s) => notGraded(statuses.get(s.id))).length;
  const shown = task.students.filter((s) => {
    const st = statuses.get(s.id);
    if (filter === "needsCheck") return toCheck(st);
    if (filter === "pending") return notGraded(st);
    return true;
  });
  const showNis = task.students.some((s) => s.nis);
  const toggle = (p: Panel) => setPanel(panel === p ? null : p);

  async function remove(id: string, name: string) {
    if (!(await confirmAction(t("students.deleteConfirm", { name })))) return;
    update(task.id, (x) => ({
      ...x,
      students: x.students.filter((s) => s.id !== id),
      queue: x.queue?.filter((q) => q !== id) ?? null,
    }));
  }

  return (
    <div className="flex flex-col gap-4">
      <QueueBar task={task} />

      <div className="flex flex-wrap gap-2">
        <Button
          variant={panel === "import" ? "secondary" : "outline"}
          onClick={() => toggle("import")}
        >
          <FileUp />
          {t("students.import")}
        </Button>
        <Button
          variant={panel === "files" ? "secondary" : "outline"}
          onClick={() => toggle("files")}
        >
          <Files />
          {t("fileImport.button")}
        </Button>
        <Button variant={panel === "add" ? "secondary" : "outline"} onClick={() => toggle("add")}>
          <Plus />
          {t("students.add")}
        </Button>
        {task.students.length === 0 && classes.length > 0 && (
          <Button
            variant={panel === "class" ? "secondary" : "outline"}
            onClick={() => toggle("class")}
          >
            <Users />
            {t("classes.startFrom")}
          </Button>
        )}
        {task.students.some((s) => s.result) && (
          <Button
            variant={panel === "formula" ? "secondary" : "outline"}
            onClick={() => toggle("formula")}
          >
            <Calculator />
            {t("finalScore.button")}
          </Button>
        )}
      </div>

      {panel === "import" && <ImportPanel task={task} onDone={() => setPanel(null)} />}
      {panel === "files" && <FileImportPanel task={task} onDone={() => setPanel(null)} />}
      {panel === "add" && <AddAnswer task={task} onDone={() => setPanel(null)} />}
      {panel === "formula" && <FinalScorePanel task={task} onDone={() => setPanel(null)} />}
      {panel === "class" && (
        <div className="flex flex-col gap-2 rounded-lg border p-4 text-sm">
          <p className="font-medium text-base">{t("classes.startFrom")}</p>
          <p className="text-muted-foreground">{t("classes.startFromDesc")}</p>
          <div className="flex flex-wrap gap-2">
            {classes.map((c) => (
              <Button
                key={c.id}
                variant="outline"
                onClick={() => {
                  update(task.id, (x) => ({ ...x, students: studentsFromClass(c) }));
                  setPanel("import");
                }}
              >
                {c.name} ({t("classes.count", { count: c.students.length })})
              </Button>
            ))}
          </div>
        </div>
      )}

      {task.students.length > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {(["all", "needsCheck", "pending"] as const).map((f) => (
              <Button
                key={f}
                size="sm"
                variant={filter === f ? "secondary" : "ghost"}
                onClick={() => setFilter(f)}
              >
                {t(`students.filters.${f}`, {
                  count:
                    f === "all" ? task.students.length : f === "needsCheck" ? needsCheck : pending,
                })}
              </Button>
            ))}
          </div>
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead className="bg-muted text-left">
                <tr>
                  <th className="px-3 py-2 font-medium">{t("taskExport.no")}</th>
                  <th className="px-3 py-2 font-medium">{t("students.name")}</th>
                  {showNis && <th className="px-3 py-2 font-medium">{t("students.nis")}</th>}
                  {criteria.map((c) => (
                    <th
                      key={c.id}
                      className="max-w-28 px-2 py-2 text-right font-medium"
                      title={c.name}
                    >
                      <span className="line-clamp-2">{c.name}</span>
                    </th>
                  ))}
                  <th className="px-2 py-2 text-right font-medium">{t("students.total")}</th>
                  <th className="px-2 py-2 text-right font-medium">{t("result.finalScore")}</th>
                  <th className="px-3 py-2 font-medium">{t("students.status")}</th>
                  <th className="px-2 py-2">
                    <span className="sr-only">{t("students.actions")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((s) => {
                  const st = statuses.get(s.id) ?? "pending";
                  const grading = running?.studentId === s.id && busyHere;
                  const { total, max } = scoreTotal(task, s);
                  return (
                    <tr
                      key={s.id}
                      className={cn(
                        "cursor-pointer border-t hover:bg-accent/50",
                        grading && "bg-primary/5",
                      )}
                      onClick={() =>
                        onOpen(
                          s.id,
                          shown.map((x) => x.id),
                        )
                      }
                    >
                      <td className="px-3 py-2 text-muted-foreground">
                        {task.students.indexOf(s) + 1}
                      </td>
                      <td className="px-3 py-2">
                        <button type="button" className="text-left font-medium hover:underline">
                          {s.name || t("result.student")}
                        </button>
                      </td>
                      {showNis && <td className="px-3 py-2 text-muted-foreground">{s.nis}</td>}
                      {criteria.map((c) => {
                        const g = gradeFor(s, c.id);
                        const failed = s.result?.criteria.some(
                          (x) => x.criterionId === c.id && "error" in x,
                        );
                        return (
                          <td key={c.id} className="px-2 py-2 text-right tabular-nums">
                            {g ? (
                              <span
                                className={
                                  g.secondOpinion ? "text-amber-700 dark:text-amber-400" : ""
                                }
                              >
                                {g.score}
                                <span className="text-muted-foreground text-xs">
                                  /{criterionMax(c)}
                                </span>
                              </span>
                            ) : failed ? (
                              <span className="text-destructive">!</span>
                            ) : (
                              <span className="text-muted-foreground">–</span>
                            )}
                          </td>
                        );
                      })}
                      <td className="px-2 py-2 text-right tabular-nums">
                        {s.result ? `${total}/${max}` : "–"}
                      </td>
                      <td className="px-2 py-2 text-right font-medium tabular-nums">
                        {s.finalScore || "–"}
                      </td>
                      <td className="px-3 py-2">
                        <StatusBadge status={st} grading={grading} />
                      </td>
                      <td className="px-2 py-2 text-right">
                        <Button
                          variant="ghost"
                          size="icon"
                          disabled={grading}
                          aria-label={t("students.delete", { name: s.name })}
                          onClick={(e) => {
                            e.stopPropagation();
                            void remove(s.id, s.name);
                          }}
                        >
                          <Trash2 />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <ExportBar task={task} />
        </>
      )}
    </div>
  );
}

function ExportBar({ task }: { task: Task }) {
  const { t } = useTranslation();
  const { models } = useAppState();
  const [copied, setCopied] = useState(false);
  const [exported, setExported] = useState<string | null>(null);
  const [error, setError] = useState<{ message: string; detail?: string } | null>(null);
  const [saveClass, setSaveClass] = useState(false);
  const graded = task.students.some((s) => s.result);

  async function exportRecap() {
    setError(null);
    const path = await saveDialog({
      defaultPath: `${safeFileName(task.name || t("tasks.untitled"))}.xlsx`,
      filters: [{ name: "Excel", extensions: ["xlsx"] }],
    });
    if (!path) return;
    try {
      const names = new Map(models.map((m) => [m.spec.id, m.spec.displayName]));
      await api.exportXlsx(path, taskSheets(t, task, names));
      setExported(path);
    } catch (e) {
      setError(describeGradingError(t, e));
    }
  }

  async function copySuggestions() {
    await navigator.clipboard.writeText(suggestionsText(t, task));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <Button disabled={!graded} onClick={() => void exportRecap()}>
          <FileSpreadsheet />
          {t("taskExport.button")}
        </Button>
        <Button variant="outline" disabled={!graded} onClick={() => void copySuggestions()}>
          {copied ? <Check /> : <ClipboardCopy />}
          {copied ? t("common.copied") : t("taskExport.copySuggestions")}
        </Button>
        <Button variant="ghost" onClick={() => setSaveClass(!saveClass)}>
          <Users />
          {t("classes.saveAs")}
        </Button>
      </div>
      <FeedbackPdfButtons task={task} onError={setError} onDone={setExported} />
      {exported && (
        <p className="text-muted-foreground text-sm">{t("result.exported", { path: exported })}</p>
      )}
      <ErrorAlert error={error} />
      {saveClass && <SaveClassForm task={task} />}
    </div>
  );
}
