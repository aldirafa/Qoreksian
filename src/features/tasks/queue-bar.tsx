import { Loader2, Pause, Play, Square } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { modelIdFor } from "@/features/ai/client";
import { AiError } from "@/features/ai/providers";
import { useAiSettings } from "@/features/ai/settings";
import { useAiReady } from "@/features/ai/use-ai-ready";
import {
  describeGradingError,
  formatDuration,
  formatEstimate,
  RunNote,
} from "@/features/grading/job-status";
import { rubricProblems } from "@/features/grading/rubric";
import { ErrorAlert } from "@/features/grading/rubric-section";
import { secondsPerCriterion, secondsPerPage } from "@/features/grading/speed";
import { useAiOwner } from "@/lib/ai-lock";
import { useAppState } from "@/lib/app-state";
import { useQueue } from "./queue";
import { useTasks } from "./store";
import { criteriaLeft, gradable, readable, studentStatus, type Task } from "./task";

/**
 * Criteria still to grade and handwritten pages still to read for these students, and
 * about how long that takes here.
 */
export function useEstimate(task: Task, studentIds: string[]) {
  const { engine } = useAppState();
  useAiSettings();
  const byId = new Map(task.students.map((s) => [s.id, s]));
  let criteria = 0;
  let pages = 0;
  for (const id of studentIds) {
    const s = byId.get(id);
    if (s && readable(s)) pages += s.pages?.length ?? 0;
    else if (s && gradable(task, s)) criteria += criteriaLeft(task, s).length;
  }
  const local = engine?.modelId ?? null;
  const speed = secondsPerCriterion(modelIdFor("grade", local), task.style, task.consistency);
  const pageSpeed = secondsPerPage(modelIdFor("read", local));
  return {
    criteria,
    pages,
    ms: (criteria * speed.seconds + pages * pageSpeed.seconds) * 1000,
    measured: speed.measured && (pages === 0 || pageSpeed.measured),
  };
}

/** Start, follow, pause or stop grading the whole class. */
export function QueueBar({ task }: { task: Task }) {
  const { t } = useTranslation();
  const { refreshEngine } = useAppState();
  const { running, errors, start, pause, stop } = useQueue();
  const { get, open, update } = useTasks();
  const aiOwner = useAiOwner();
  const here = running?.taskId === task.id ? running : null;
  const waiting = task.queue ?? [];
  const toRead = task.students.filter((s) => readable(s)).map((s) => s.id);
  const toGrade = task.students.filter((s) => gradable(task, s)).map((s) => s.id);
  const toCheck = task.students.filter((s) => studentStatus(task, s) === "readCheck").length;
  // Reading first: the teacher can check transcripts while the rest is graded.
  const todo = [...toRead, ...toGrade];
  // Resuming also picks up answers added while paused (e.g. imported photos).
  const resumeIds = [...waiting, ...todo.filter((id) => !waiting.includes(id))];
  const estimate = useEstimate(task, here ? waiting : waiting.length ? resumeIds : todo);
  const error = errors[task.id];

  const [now, setNow] = useState(Date.now());
  const ticking = here !== null;
  useEffect(() => {
    if (!ticking) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [ticking]);

  const ai = useAiReady();
  const ready =
    (toRead.length === 0 || ai.read) &&
    (toGrade.length === 0 && waiting.length === 0 ? true : ai.grade);
  const rubricOk = task.rubric !== null && rubricProblems(task.rubric).length === 0;
  const blocked = !ready
    ? t("grading.needEngine")
    : !rubricOk
      ? t("queue.needRubric")
      : aiOwner === "single"
        ? t("queue.aiBusy")
        : running && !here
          ? t("queue.otherTask", { name: get(running.taskId)?.name || t("tasks.untitled") })
          : null;

  async function go(ids?: string[], opts?: { local?: boolean }) {
    try {
      await start(task.id, ids, opts);
    } finally {
      await refreshEngine();
    }
  }

  if (here) {
    const current = task.students.find((s) => s.id === here.studentId);
    const p = here.progress;
    const percent = here.total ? Math.round((here.done / here.total) * 100) : 0;
    return (
      <div className="flex flex-col gap-3 rounded-lg border bg-muted/50 p-4 text-sm" role="status">
        <div className="flex flex-wrap items-center gap-3">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          <span className="font-medium">
            {here.stopping
              ? t(`queue.stopping.${here.stopping}`)
              : t(here.reading ? "queue.reading" : "queue.grading", {
                  name: current?.name || t("result.student"),
                  index: here.done + 1,
                  total: here.total,
                })}
          </span>
          {here.reading && !here.stopping && (
            <span className="text-muted-foreground">
              {t("queue.readingPage", { page: here.reading.page, pages: here.reading.pages })}
            </span>
          )}
          {p && !here.stopping && (
            <span className="text-muted-foreground">
              {t(p.pass === 2 ? "job.gradeSecond" : "job.grade", {
                index: p.index + 1,
                total: p.total,
              })}
            </span>
          )}
          <div className="ml-auto flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={!!here.stopping}
              onClick={() => void pause()}
            >
              <Pause />
              {t("queue.pause")}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={!!here.stopping}
              onClick={() => void stop()}
            >
              <Square />
              {t("common.stop")}
            </Button>
          </div>
        </div>
        <Progress value={percent} label={t("queue.progress")} />
        <p className="text-muted-foreground">
          {t("queue.elapsed", { time: formatDuration(t, Math.max(0, now - here.startedAt)) })}
          {estimate.ms > 0 && ` · ${t("queue.left", { time: formatEstimate(t, estimate.ms) })}`}
          {" · "}
          {t("queue.leaveIt")}
        </p>
        {here.stopping && <p className="text-muted-foreground">{t("queue.stoppingHint")}</p>}
        {!here.awake && <p className="text-amber-700 dark:text-amber-400">{t("queue.maySleep")}</p>}
      </div>
    );
  }

  if (task.students.length === 0)
    return (
      <p className="rounded-lg border p-4 text-muted-foreground text-sm">{t("queue.noStudents")}</p>
    );

  return (
    <div className="flex flex-col gap-3 rounded-lg border p-4 text-sm">
      {task.lastRun && waiting.length === 0 && (
        <p className="flex flex-wrap items-center gap-x-1">
          <span className="font-medium">
            {t("queue.finished", { count: task.lastRun.students })}
          </span>
          <RunNote run={task.lastRun} />
        </p>
      )}
      {waiting.length > 0 ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-medium">{t("queue.paused", { count: resumeIds.length })}</span>
          <div className="ml-auto flex gap-2">
            <Button disabled={!!blocked} onClick={() => void go(resumeIds)}>
              <Play />
              {t("queue.resume")}
            </Button>
            <Button variant="ghost" onClick={() => update(task.id, (x) => ({ ...x, queue: null }))}>
              <Square />
              {t("common.stop")}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          {todo.length > 0 ? (
            <Button size="lg" disabled={!!blocked} onClick={() => void go(todo)}>
              <Play />
              {toRead.length === 0
                ? t("queue.start", { count: toGrade.length })
                : toGrade.length === 0
                  ? t("queue.startRead", { count: toRead.length })
                  : t("queue.startBoth", { count: toGrade.length, read: toRead.length })}
            </Button>
          ) : (
            <span className="text-muted-foreground">
              {toCheck > 0 ? t("queue.checkTranscripts", { count: toCheck }) : t("queue.allDone")}
            </span>
          )}
        </div>
      )}
      {(waiting.length > 0 || todo.length > 0) && estimate.ms > 0 && (
        <p className="text-muted-foreground">
          {estimate.criteria > 0 &&
            t(estimate.measured ? "queue.estimate" : "queue.estimateRough", {
              time: formatEstimate(t, estimate.ms),
              count: estimate.criteria,
            })}
          {estimate.criteria === 0 &&
            t(estimate.measured ? "queue.estimateRead" : "queue.estimateReadRough", {
              time: formatEstimate(t, estimate.ms),
              count: estimate.pages,
            })}
          {estimate.criteria > 0 &&
            estimate.pages > 0 &&
            ` ${t("queue.estimatePages", { count: estimate.pages })}`}{" "}
          {t("queue.leaveIt")}
        </p>
      )}
      {toRead.length > 0 && waiting.length === 0 && (
        <p className="text-muted-foreground">{t("queue.readNote")}</p>
      )}
      {blocked && <p className="text-muted-foreground">{blocked}</p>}
      {running && !here && (
        <Button
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => open(running.taskId)}
        >
          {t("queue.openOther")}
        </Button>
      )}
      {error !== undefined && (
        <>
          <Alert>
            <AlertDescription>{t("queue.pausedByError")}</AlertDescription>
          </Alert>
          <ErrorAlert error={describeGradingError(t, error)} />
          {error instanceof AiError && ai.local && (
            <div className="flex flex-col gap-2">
              <p className="text-muted-foreground">{t("onlineAi.carryOnLocalDesc")}</p>
              <Button
                variant="outline"
                className="self-start"
                disabled={running !== null}
                onClick={() => void go(resumeIds, { local: true })}
              >
                {t("onlineAi.carryOnLocal")}
              </Button>
            </div>
          )}
          {error instanceof AiError && !ai.local && (
            <p className="text-muted-foreground">{t("onlineAi.carryOnLocalNeedsEngine")}</p>
          )}
        </>
      )}
    </div>
  );
}
