import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { FileImage, Files, FileText, Loader2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { describeGradingError } from "@/features/grading/job-status";
import { ErrorAlert } from "@/features/grading/rubric-section";
import { api, isAppError } from "@/lib/api";
import { confirmAction } from "@/lib/tauri";
import {
  ANSWER_FILE_EXTENSIONS,
  type FileGroup,
  fileKind,
  fileName,
  groupFiles,
} from "./file-import";
import { type AnswerPage, pagesOfFile, savePages } from "./pages";
import { useTasks } from "./store";
import { newStudent, type Student, type Task } from "./task";

const NEW = "__new__";

type Problem = { file: string; message: string };

/** Import answers as files: one or more per student (Word, PDF, text or photos). */
export function FileImportPanel({ task, onDone }: { task: Task; onDone: () => void }) {
  const { t } = useTranslation();
  const { update, get, flush } = useTasks();
  const [groups, setGroups] = useState<FileGroup[] | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [problems, setProblems] = useState<Problem[]>([]);
  const [result, setResult] = useState<{ students: number; photos: number } | null>(null);
  const [error, setError] = useState<{ message: string; detail?: string } | null>(null);

  async function pick() {
    setError(null);
    setResult(null);
    setProblems([]);
    const picked = await openDialog({
      multiple: true,
      filters: [{ name: t("fileImport.fileTypes"), extensions: ANSWER_FILE_EXTENSIONS }],
    });
    const paths = (Array.isArray(picked) ? picked : picked ? [picked] : []).filter((p) =>
      fileKind(fileName(p)),
    );
    if (paths.length) setGroups(groupFiles(paths, task.students));
  }

  const setGroup = (i: number, g: Partial<FileGroup>) =>
    setGroups((all) => all?.map((x, j) => (j === i ? { ...x, ...g } : x)) ?? null);

  /** Reads one student's files: typed text, or pages of handwriting. */
  async function readGroup(g: FileGroup, step: () => void) {
    const texts: string[] = [];
    const pages: { source: string; jpeg: Uint8Array }[] = [];
    for (const path of g.paths) {
      const name = fileName(path);
      try {
        const kind = fileKind(name);
        let text: string | null = null;
        if (kind === "text" || kind === "pdf") {
          try {
            text = await api.documentText(path);
          } catch (e) {
            // A PDF without text is a scan: read its pages as photos.
            if (!(kind === "pdf" && isAppError(e) && e.message === "empty")) throw e;
          }
        }
        if (text !== null) texts.push(text);
        else pages.push(...(await pagesOfFile(path, name)));
      } catch (e) {
        setProblems((p) => [...p, { file: name, message: describeGradingError(t, e).message }]);
      }
      step();
    }
    return { texts, pages };
  }

  async function run() {
    if (!groups) return;
    const replaced = groups.filter((g) => {
      const s = task.students.find((x) => x.id === g.studentId);
      return s && (s.answer.trim() || s.pages?.length);
    }).length;
    if (replaced && !(await confirmAction(t("fileImport.replaceConfirm", { count: replaced }))))
      return;
    const total = groups.reduce((n, g) => n + g.paths.length, 0);
    let done = 0;
    setProgress({ done, total });
    setProblems([]);
    let students = 0;
    let photos = 0;
    try {
      for (const g of groups) {
        const { texts, pages } = await readGroup(g, () => setProgress({ done: ++done, total }));
        if (!texts.length && !pages.length) continue;
        const saved: AnswerPage[] = pages.length ? await savePages(task.id, pages) : [];
        const fill = (s: Student): Student => ({
          ...s,
          // Pages are read by the AI first; typed files are the answer as they are.
          answer: saved.length ? "" : texts.join("\n\n"),
          pages: saved.length ? saved : undefined,
          transcript: undefined,
          result: null,
          checked: false,
          // A final score from the formula belonged to the old answer.
          finalScore: s.finalScoreManual ? s.finalScore : "",
        });
        update(task.id, (x) => {
          const existing = g.studentId && x.students.find((s) => s.id === g.studentId);
          return {
            ...x,
            students: existing
              ? x.students.map((s) => (s.id === existing.id ? fill(s) : s))
              : [
                  ...x.students,
                  fill(newStudent({ name: g.name.trim(), number: g.number, nis: g.nis })),
                ],
          };
        });
        students += 1;
        if (saved.length) photos += 1;
      }
      await flush();
      // Pages of answers that were replaced are no longer needed.
      const keep = (get(task.id)?.students ?? []).flatMap((s) => s.pages?.map((p) => p.id) ?? []);
      await api.pagesPrune(task.id, keep).catch(() => 0);
      setResult({ students, photos });
      setGroups(null);
    } catch (e) {
      setError(describeGradingError(t, e));
    } finally {
      setProgress(null);
    }
  }

  const busy = progress !== null;
  return (
    <div className="flex flex-col gap-4 rounded-lg border p-4 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <p className="font-medium text-base">{t("fileImport.title")}</p>
        <Button variant="outline" disabled={busy} onClick={() => void pick()}>
          <Files />
          {groups ? t("fileImport.otherFiles") : t("fileImport.pick")}
        </Button>
        <Button variant="ghost" className="ml-auto" disabled={busy} onClick={onDone}>
          {t("students.close")}
        </Button>
      </div>
      {!groups && !result && (
        <div className="flex flex-col gap-1 text-muted-foreground">
          <p>{t("fileImport.desc")}</p>
          <p>{t("fileImport.naming")}</p>
        </div>
      )}
      <ErrorAlert error={error} />
      {result && (
        <p>
          {t("fileImport.done", { count: result.students })}{" "}
          {result.photos > 0 && t("fileImport.donePhotos", { count: result.photos })}
        </p>
      )}
      {problems.length > 0 && (
        <div className="flex flex-col gap-1 text-destructive">
          <p className="font-medium">{t("fileImport.problems")}</p>
          <ul className="list-disc pl-5">
            {problems.map((p) => (
              <li key={p.file}>
                {p.file}: {p.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      {groups && (
        <>
          <p className="text-muted-foreground">
            {t("fileImport.found", {
              files: groups.reduce((n, g) => n + g.paths.length, 0),
              count: groups.length,
            })}
          </p>
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full">
              <thead className="bg-muted text-left">
                <tr>
                  <th className="px-3 py-2 font-medium">{t("fileImport.files")}</th>
                  <th className="px-3 py-2 font-medium">{t("fileImport.student")}</th>
                </tr>
              </thead>
              <tbody>
                {groups.map((g, i) => (
                  <tr key={g.paths[0]} className="border-t align-top">
                    <td className="px-3 py-2">
                      <ul className="flex flex-col gap-0.5">
                        {g.paths.map((p) => (
                          <li key={p} className="flex items-center gap-1.5">
                            {fileKind(fileName(p)) === "photo" ? (
                              <FileImage className="size-4 shrink-0 text-muted-foreground" />
                            ) : (
                              <FileText className="size-4 shrink-0 text-muted-foreground" />
                            )}
                            {fileName(p)}
                          </li>
                        ))}
                      </ul>
                    </td>
                    <td className="flex flex-wrap gap-2 px-3 py-2">
                      <select
                        className="h-9 max-w-64 rounded-md border bg-transparent px-2 dark:bg-input/30"
                        aria-label={t("fileImport.student")}
                        value={g.studentId ?? NEW}
                        disabled={busy}
                        onChange={(e) => {
                          const s = task.students.find((x) => x.id === e.target.value);
                          setGroup(i, s ? { studentId: s.id, name: s.name } : { studentId: null });
                        }}
                      >
                        <option value={NEW}>{t("fileImport.newStudent")}</option>
                        {task.students.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.number ? `${s.number}. ` : ""}
                            {s.name || t("result.student")}
                          </option>
                        ))}
                      </select>
                      {g.studentId === null && (
                        <Input
                          className="w-56"
                          aria-label={t("students.name")}
                          placeholder={t("students.name")}
                          value={g.name}
                          disabled={busy}
                          onChange={(e) => setGroup(i, { name: e.target.value })}
                        />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {progress ? (
            <div className="flex flex-col gap-2">
              <p className="flex items-center gap-2">
                <Loader2 className="size-4 animate-spin" aria-hidden />
                {t("fileImport.reading", { done: progress.done, total: progress.total })}
              </p>
              <Progress
                value={Math.round((progress.done / Math.max(1, progress.total)) * 100)}
                label={t("fileImport.title")}
              />
            </div>
          ) : (
            <Button
              className="self-start"
              disabled={groups.some((g) => g.studentId === null && !g.name.trim())}
              onClick={() => void run()}
            >
              {t("fileImport.import", { count: groups.length })}
            </Button>
          )}
          <p className="text-muted-foreground">{t("fileImport.photosNote")}</p>
        </>
      )}
    </div>
  );
}
