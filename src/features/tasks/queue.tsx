/**
 * Grades a class one student at a time, in the background. The queue is saved in the
 * task, so it can be paused, or picked up again after the app was closed. One failed
 * criterion does not stop the queue; an engine error pauses it.
 */

import { getCurrentWindow } from "@tauri-apps/api/window";
import i18next from "i18next";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { BadAnswerError, type GradeProgress, gradeAnswer } from "@/features/grading/grade";
import type { GradingContext } from "@/features/grading/prompts";
import { addressFor, type GradeRun } from "@/features/grading/session";
import { recordCriterionTime, speedKey } from "@/features/grading/speed";
import { findKeyword } from "@/features/grading/text-match";
import { aiLock } from "@/lib/ai-lock";
import { api, isAppError } from "@/lib/api";
import { useAppState } from "@/lib/app-state";
import { confirmAction, inDesktop } from "@/lib/tauri";
import { useTasks } from "./store";
import {
  calibrationExamples,
  criteriaLeft,
  gradable,
  type Student,
  type StudentResult,
  type Task,
} from "./task";

export type Running = {
  taskId: string;
  studentId: string;
  /** Students finished in this run, out of how many were queued when it started. */
  done: number;
  total: number;
  progress: GradeProgress | null;
  /** When this run started, to show the time taken so far. */
  startedAt: number;
  /** Set after Jeda or Hentikan, until the current AI call has stopped. */
  stopping: "pause" | "stop" | null;
  /** False when this laptop could not be kept awake. */
  awake: boolean;
};

type Queue = {
  running: Running | null;
  /** Why a task's queue paused by itself, if it did. */
  errors: Record<string, unknown>;
  /**
   * Grades these students (or the task's saved queue) and returns when done or paused.
   * `first`: grade only these now, and keep the rest of a paused queue waiting.
   */
  start: (taskId: string, studentIds?: string[], opts?: { first?: boolean }) => Promise<void>;
  pause: () => Promise<void>;
  stop: () => Promise<void>;
};

const Ctx = createContext<Queue | null>(null);

/** "BUDI SANTOSO" from an e-Rapor list reads better as "Budi Santoso" in a suggestion. */
export function friendlyName(name: string) {
  const n = name.trim().replace(/\s+/g, " ");
  if (n !== n.toLocaleUpperCase("id")) return n;
  return n.toLocaleLowerCase("id").replace(/(^|[\s'-])(\p{L})/gu, (m) => m.toLocaleUpperCase("id"));
}

export function taskContext(task: Task, s: Student): GradingContext {
  return {
    question: task.question,
    essayLanguage: task.essayLanguage.trim() || "Bahasa Indonesia",
    feedbackLanguage: task.feedbackLanguage.trim() || "Bahasa Indonesia",
    style: task.style,
    address: addressFor({
      address: task.address,
      customAddress: task.customAddress,
      studentName: friendlyName(s.name),
    }),
  };
}

/** Puts a new or regraded criterion in the result, in rubric order. */
function withCriterion(
  task: Task,
  result: StudentResult | null,
  g: StudentResult["criteria"][number],
): StudentResult {
  const others = (result?.criteria ?? []).filter((x) => x.criterionId !== g.criterionId);
  const order = (id: string) => task.rubric?.criteria.findIndex((c) => c.id === id) ?? 0;
  return {
    keywords: result?.keywords ?? [],
    run: result?.run,
    criteria: [...others, g].sort((a, b) => order(a.criterionId) - order(b.criterionId)),
  };
}

export function QueueProvider({ children }: { children: ReactNode }) {
  const tasks = useTasks();
  const { engine } = useAppState();
  const modelId = useRef<string | null>(null);
  modelId.current = engine?.modelId ?? null;
  const [running, setRunning] = useState<Running | null>(null);
  const [errors, setErrors] = useState<Record<string, unknown>>({});
  const stopping = useRef<Running["stopping"]>(null);
  const { get, update, updateStudent, flush } = tasks;
  const runningNow = useRef(false);
  runningNow.current = running !== null;
  const flushNow = useRef(flush);
  flushNow.current = flush;

  // Closing mid-run loses nothing (the queue is saved), but ask, and save the last changes.
  useEffect(() => {
    if (!inDesktop()) return;
    let unlisten: (() => void) | undefined;
    let gone = false;
    void getCurrentWindow()
      .onCloseRequested(async (e) => {
        if (runningNow.current && !(await confirmAction(i18next.t("queue.closeConfirm")))) {
          e.preventDefault();
          return;
        }
        await flushNow.current();
      })
      .then((u) => {
        if (gone) u();
        else unlisten = u;
      });
    return () => {
      gone = true;
      unlisten?.();
    };
  }, []);

  const dequeue = useCallback(
    (taskId: string, studentId: string) =>
      update(taskId, (t) => ({ ...t, queue: (t.queue ?? []).filter((id) => id !== studentId) })),
    [update],
  );

  const gradeOne = useCallback(
    async (task: Task, s: Student, onProgress: (p: GradeProgress) => void) => {
      const rubric = task.rubric;
      if (!rubric) return;
      const left = criteriaLeft(task, s);
      const key = speedKey(modelId.current, task.style, task.consistency);
      let last = Date.now();
      const started = last;
      await gradeAnswer({
        ctx: taskContext(task, s),
        rubric: { ...rubric, criteria: left },
        answer: s.answer,
        keywords: [],
        consistency: task.consistency,
        // Read the task again per criterion: the teacher may check answers meanwhile.
        examples: (criterionId) => calibrationExamples(get(task.id) ?? task, criterionId, s.id),
        onProgress,
        onCriterion: (g) => {
          const now = Date.now();
          if (!("error" in g)) recordCriterionTime(key, now - last);
          last = now;
          updateStudent(task.id, s.id, (x) => ({
            ...x,
            checked: false,
            result: withCriterion(task, x.result, g),
          }));
        },
        isCancelled: () => stopping.current !== null,
      });
      if (stopping.current) return;
      const keywords = task.keywords
        .filter((k) => k.trim())
        .map((keyword) => ({ keyword, spans: findKeyword(s.answer, keyword) }));
      updateStudent(task.id, s.id, (x) => {
        const before = x.result?.run;
        const run: GradeRun = {
          ms: (before?.ms ?? 0) + (Date.now() - started),
          modelId: modelId.current,
          style: task.style,
          consistency: task.consistency,
        };
        return { ...x, result: { criteria: x.result?.criteria ?? [], keywords, run } };
      });
    },
    [get, updateStudent],
  );

  const start = useCallback(
    async (taskId: string, studentIds?: string[], opts?: { first?: boolean }) => {
      if (!aiLock.take("queue")) return;
      stopping.current = null;
      setErrors(({ [taskId]: _, ...rest }) => rest);
      if (studentIds)
        update(taskId, (t) => ({
          ...t,
          queue: opts?.first
            ? [...studentIds, ...(t.queue ?? []).filter((id) => !studentIds.includes(id))]
            : studentIds,
        }));
      const total =
        opts?.first && studentIds ? studentIds.length : (get(taskId)?.queue?.length ?? 0);
      const awake = await api.keepAwake(true).catch(() => false);
      const startedAt = Date.now();
      let done = 0;
      /** Queue entries dealt with, skipped ones included. */
      let seen = 0;
      let retried = false;
      try {
        while (!stopping.current && seen < total) {
          const task = get(taskId);
          const id = task?.queue?.[0];
          if (!task || !id) break;
          const s = task.students.find((x) => x.id === id);
          if (!s || !gradable(task, s)) {
            dequeue(taskId, id);
            seen += 1;
            continue;
          }
          const state = { taskId, studentId: id, done, total, startedAt, stopping: null, awake };
          setRunning({ ...state, progress: null });
          try {
            await gradeOne(task, s, (progress) => setRunning({ ...state, progress }));
          } catch (e) {
            if (stopping.current) break;
            // The GPU failed and the model moved to the CPU: try this student again once.
            if (isAppError(e) && e.kind === "gpu_faulty_switched" && !retried) {
              retried = true;
              continue;
            }
            if (!(e instanceof BadAnswerError)) {
              setErrors((all) => ({ ...all, [taskId]: e }));
              break;
            }
          }
          if (stopping.current) break;
          retried = false;
          dequeue(taskId, id);
          done += 1;
          seen += 1;
        }
        const finished = !get(taskId)?.queue?.length;
        if (stopping.current === "stop" || finished) update(taskId, (t) => ({ ...t, queue: null }));
        const task = get(taskId);
        if (finished && done > 0 && task)
          update(taskId, (t) => ({
            ...t,
            lastRun: {
              students: done,
              ms: Date.now() - startedAt,
              modelId: modelId.current,
              style: task.style,
              consistency: task.consistency,
              finishedAt: Date.now(),
            },
          }));
      } finally {
        stopping.current = null;
        setRunning(null);
        aiLock.release("queue");
        await api.keepAwake(false).catch(() => false);
        await flush();
      }
    },
    [get, update, dequeue, gradeOne, flush],
  );

  const halt = useCallback(async (how: "pause" | "stop") => {
    stopping.current = how;
    setRunning((r) => (r ? { ...r, stopping: how } : r));
    await api.chatCancel();
  }, []);
  const pause = useCallback(() => halt("pause"), [halt]);
  const stop = useCallback(() => halt("stop"), [halt]);

  const value = useMemo(
    () => ({ running, errors, start, pause, stop }),
    [running, errors, start, pause, stop],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useQueue() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useQueue must be used inside <QueueProvider>");
  return ctx;
}
