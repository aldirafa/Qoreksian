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
import { cancelAi, modelIdFor, setLocalOnly } from "@/features/ai/client";
import { BadAnswerError, type GradeProgress, gradeAnswer } from "@/features/grading/grade";
import type { GradingContext } from "@/features/grading/prompts";
import { addressFor, type GradeRun } from "@/features/grading/session";
import { recordCriterionTime, recordPageTime, speedKey } from "@/features/grading/speed";
import { findKeyword } from "@/features/grading/text-match";
import { aiLock } from "@/lib/ai-lock";
import { api, isAppError } from "@/lib/api";
import { useAppState } from "@/lib/app-state";
import { confirmAction, inDesktop } from "@/lib/tauri";
import { pageForAi } from "./pages";
import { useTasks } from "./store";
import {
  calibrationExamples,
  criteriaLeft,
  gradable,
  readable,
  type Student,
  type StudentResult,
  type Task,
} from "./task";
import { joinPages, transcribePage } from "./transcribe";

export type Running = {
  taskId: string;
  studentId: string;
  /** Students finished in this run, out of how many were queued when it started. */
  done: number;
  total: number;
  progress: GradeProgress | null;
  /** Reading a handwritten answer: which page, of how many. */
  reading: { page: number; pages: number } | null;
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
   * `local`: use only the local engine in this run, whatever the online AI setting.
   */
  start: (
    taskId: string,
    studentIds?: string[],
    opts?: { first?: boolean; local?: boolean },
  ) => Promise<void>;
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
      const model = modelIdFor("grade", modelId.current);
      const key = speedKey(model, task.style, task.consistency);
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
          modelId: model,
          style: task.style,
          consistency: task.consistency,
        };
        return { ...x, result: { criteria: x.result?.criteria ?? [], keywords, run } };
      });
    },
    [get, updateStudent],
  );

  /** Reads a student's handwritten pages; the teacher checks the transcript next. */
  const readOne = useCallback(
    async (task: Task, s: Student, onPage: (page: number, pages: number) => void) => {
      const pages = s.pages ?? [];
      const texts: string[] = [];
      for (const [i, p] of pages.entries()) {
        if (stopping.current) return;
        onPage(i + 1, pages.length);
        const started = Date.now();
        const { text } = await transcribePage(await pageForAi(task.id, p.id), {
          language: task.essayLanguage.trim() || "Bahasa Indonesia",
          page: i + 1,
          pages: pages.length,
        });
        recordPageTime(modelIdFor("read", modelId.current), Date.now() - started);
        texts.push(text);
      }
      if (stopping.current) return;
      updateStudent(task.id, s.id, (x) => ({
        ...x,
        answer: joinPages(texts),
        transcript: "read",
        result: null,
        checked: false,
      }));
    },
    [updateStudent],
  );

  const start = useCallback(
    async (taskId: string, studentIds?: string[], opts?: { first?: boolean; local?: boolean }) => {
      if (!aiLock.take("queue")) return;
      setLocalOnly(opts?.local ?? false);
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
      /** Students graded (not only read) in this run. */
      let graded = 0;
      /** Queue entries dealt with, skipped ones included. */
      let seen = 0;
      let retried = false;
      try {
        while (!stopping.current && seen < total) {
          const task = get(taskId);
          const id = task?.queue?.[0];
          if (!task || !id) break;
          const s = task.students.find((x) => x.id === id);
          const reading = s ? readable(s) : false;
          if (!s || !(reading || gradable(task, s))) {
            dequeue(taskId, id);
            seen += 1;
            continue;
          }
          const state = { taskId, studentId: id, done, total, startedAt, stopping: null, awake };
          setRunning({ ...state, progress: null, reading: null });
          try {
            if (reading)
              await readOne(task, s, (page, pages) =>
                setRunning({ ...state, progress: null, reading: { page, pages } }),
              );
            else
              await gradeOne(task, s, (progress) =>
                setRunning({ ...state, progress, reading: null }),
              );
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
          if (!reading) graded += 1;
          seen += 1;
        }
        const finished = !get(taskId)?.queue?.length;
        if (stopping.current === "stop" || finished) update(taskId, (t) => ({ ...t, queue: null }));
        const task = get(taskId);
        if (finished && graded > 0 && task)
          update(taskId, (t) => ({
            ...t,
            lastRun: {
              students: graded,
              ms: Date.now() - startedAt,
              modelId: modelIdFor("grade", modelId.current),
              style: task.style,
              consistency: task.consistency,
              finishedAt: Date.now(),
            },
          }));
      } finally {
        stopping.current = null;
        setLocalOnly(false);
        setRunning(null);
        aiLock.release("queue");
        await api.keepAwake(false).catch(() => false);
        await flush();
      }
    },
    [get, update, dequeue, gradeOne, readOne, flush],
  );

  const halt = useCallback(async (how: "pause" | "stop") => {
    stopping.current = how;
    setRunning((r) => (r ? { ...r, stopping: how } : r));
    await cancelAi();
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
