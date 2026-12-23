import { join } from "@tauri-apps/api/path";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { Files, FileText, Loader2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { describeGradingError } from "@/features/grading/job-status";
import { safeFileName } from "@/features/grading/result-view";
import { api } from "@/lib/api";
import { confirmAction } from "@/lib/tauri";
import { feedbackDoc, pdfBytes, pdfFileNames } from "./feedback-pdf";
import { fullyGraded, type Task } from "./task";

type Err = { message: string; detail?: string } | null;

/** Feedback PDFs for the students: a folder with one file each, or one file to print. */
export function FeedbackPdfButtons({
  task,
  onError,
  onDone,
}: {
  task: Task;
  onError: (e: Err) => void;
  onDone: (path: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const [busy, setBusy] = useState<string | null>(null);
  const students = task.students.filter((s) => fullyGraded(task, s));
  const unchecked = students.filter((s) => !s.checked).length;
  const date = new Date().toLocaleDateString(i18n.language, { dateStyle: "long" });

  /** The teacher decides the grades: say so when some were not looked at yet. */
  async function okToSend() {
    return unchecked === 0 || confirmAction(t("pdf.uncheckedConfirm", { count: unchecked }));
  }

  async function run(work: () => Promise<string | null>) {
    onError(null);
    try {
      const path = await work();
      if (path) onDone(path);
    } catch (e) {
      onError(describeGradingError(t, e));
    } finally {
      setBusy(null);
    }
  }

  const perStudent = () =>
    run(async () => {
      if (!(await okToSend())) return null;
      const dir = await openDialog({ directory: true, title: t("pdf.pickFolder") });
      if (typeof dir !== "string") return null;
      const names = pdfFileNames(students, t("result.student"));
      for (const [i, s] of students.entries()) {
        setBusy(t("pdf.making", { done: i + 1, total: students.length }));
        const bytes = await pdfBytes(feedbackDoc(t, task, [s], date));
        await api.savePdf(await join(dir, names[i] ?? `${i + 1}.pdf`), bytes);
      }
      return dir;
    });

  const combined = () =>
    run(async () => {
      if (!(await okToSend())) return null;
      const path = await saveDialog({
        defaultPath: `${safeFileName(task.name || t("tasks.untitled"))} - ${t("pdf.fileSuffix")}.pdf`,
        filters: [{ name: "PDF", extensions: ["pdf"] }],
      });
      if (!path) return null;
      setBusy(t("pdf.makingAll", { total: students.length }));
      await api.savePdf(path, await pdfBytes(feedbackDoc(t, task, students, date)));
      return path;
    });

  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          disabled={students.length === 0 || busy !== null}
          onClick={() => void perStudent()}
        >
          <Files />
          {t("pdf.perStudent")}
        </Button>
        <Button
          variant="outline"
          disabled={students.length === 0 || busy !== null}
          onClick={() => void combined()}
        >
          <FileText />
          {t("pdf.combined")}
        </Button>
        {busy && (
          <span className="flex items-center gap-2 text-muted-foreground text-sm">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            {busy}
          </span>
        )}
      </div>
      <p className="text-muted-foreground text-xs">{t("pdf.hint")}</p>
    </div>
  );
}
