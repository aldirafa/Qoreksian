/**
 * The grading session: question, rubric, answer, options and results. Kept above the
 * pages so a teacher can look at another page (or let the AI work) without losing it.
 */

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
import { cancelAi, modelIdFor } from "@/features/ai/client";
import { aiLock } from "@/lib/ai-lock";
import { api } from "@/lib/api";
import { useAppState } from "@/lib/app-state";
import { type AddressChoice, type FeedbackStyle, preferences } from "@/lib/preferences";
import {
  type CriterionGrade,
  draftRubric,
  extractRubric,
  type FeedbackOutcome,
  feedbackOnly,
  type GradeOutcome,
  type GradeProgress,
  gradeAnswer,
} from "./grade";
import type { GradingContext } from "./prompts";
import type { Rubric } from "./rubric";
import { rubricFromSheets } from "./rubric-file";
import { recordCriterionTime, speedKey } from "./speed";

export type Settings = {
  question: string;
  essayLanguage: string;
  feedbackLanguage: string;
  /** Grade against a rubric, or only give feedback (no rubric, no score). */
  mode: "rubric" | "feedbackOnly";
  rubric: Rubric | null;
  /** The rubric was changed since it was last saved (or never saved). */
  rubricUnsaved: boolean;
  /** How the AI made the current rubric, shown until another rubric replaces it. */
  rubricRun: RubricRun | null;
  studentName: string;
  answer: string;
  style: FeedbackStyle;
  address: AddressChoice;
  customAddress: string;
  keywords: string[];
  consistency: boolean;
};

type Snapshot = { question: string; answer: string; studentName: string };

/** How long the AI took and with which model; shown after the work is done. */
export type RunInfo = { ms: number; modelId: string | null };
export type RubricRun = RunInfo & { by: "read" | "draft" };
export type GradeRun = RunInfo & { style: FeedbackStyle; consistency: boolean };

export type GradeResult = Snapshot & {
  kind: "rubric";
  rubric: Rubric;
  criteria: GradeOutcome["criteria"];
  keywords: GradeOutcome["keywords"];
  /** All criteria were graded (not cancelled part way). */
  complete: boolean;
  finalScore: string;
  teacherNote: string;
  run?: GradeRun;
};

export type FeedbackResult = Snapshot & { kind: "feedbackOnly"; run?: GradeRun } & FeedbackOutcome;

export type Result = GradeResult | FeedbackResult;

export type Job =
  | { kind: "readFile" }
  | { kind: "extract" | "draft" | "feedback"; chars: number }
  | ({ kind: "grade" } & GradeProgress);

function rubricRun(by: RubricRun["by"], started: number, modelId: string | null): RubricRun {
  return { by, ms: Date.now() - started, modelId };
}

/** The word the AI uses to address the student. */
export function addressFor(s: Pick<Settings, "address" | "customAddress" | "studentName">) {
  if (s.address === "anda") return "Anda";
  if (s.address === "nama") return s.studentName.trim() || "kamu";
  if (s.address === "custom") return s.customAddress.trim() || "kamu";
  return "kamu";
}

function context(s: Settings): GradingContext {
  return {
    question: s.question,
    essayLanguage: s.essayLanguage.trim() || "Bahasa Indonesia",
    feedbackLanguage: s.feedbackLanguage.trim() || "Bahasa Indonesia",
    style: s.style,
    address: addressFor(s),
  };
}

type Grading = {
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
  setRubric: (rubric: Rubric | null, saved?: boolean, run?: RubricRun) => void;
  job: Job | null;
  result: Result | null;
  setResult: (r: Result | null) => void;
  updateGrade: (criterionId: string, patch: Partial<CriterionGrade>) => void;
  /** Reads a rubric file and has the AI turn it into a rubric. */
  importRubricFile: (path: string, name: string) => Promise<void>;
  importRubricText: (text: string, name: string) => Promise<void>;
  draftRubric: (notes: string, name: string) => Promise<void>;
  run: () => Promise<void>;
  cancel: () => Promise<void>;
};

const Ctx = createContext<Grading | null>(null);

function initialSettings(init?: Partial<Settings>): Settings {
  return {
    question: "",
    essayLanguage: preferences.essayLanguage(),
    feedbackLanguage: preferences.feedbackLanguage(),
    mode: "rubric",
    rubric: null,
    rubricUnsaved: false,
    rubricRun: null,
    studentName: "",
    answer: "",
    style: preferences.feedbackStyle(),
    address: preferences.address(),
    customAddress: preferences.customAddress(),
    keywords: [],
    consistency: preferences.consistency(),
    ...init,
  };
}

/** Options the teacher is likely to want again next time. */
function remember(patch: Partial<Settings>) {
  if (patch.style) preferences.setFeedbackStyle(patch.style);
  if (patch.address) preferences.setAddress(patch.address);
  if (patch.customAddress !== undefined) preferences.setCustomAddress(patch.customAddress);
  if (patch.essayLanguage !== undefined) preferences.setEssayLanguage(patch.essayLanguage);
  if (patch.feedbackLanguage !== undefined) preferences.setFeedbackLanguage(patch.feedbackLanguage);
  if (patch.consistency !== undefined) preferences.setConsistency(patch.consistency);
}

/**
 * `initial` and `onChange` let a class task reuse the question, rubric and options
 * sections with its own settings.
 */
export function GradingProvider({
  children,
  initial,
  onChange,
}: {
  children: ReactNode;
  initial?: Partial<Settings>;
  onChange?: (s: Settings) => void;
}) {
  const [settings, setSettings] = useState<Settings>(() => initialSettings(initial));
  const [job, setJob] = useState<Job | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const cancelled = useRef(false);
  const { engine } = useAppState();
  const modelId = useRef<string | null>(null);
  modelId.current = modelIdFor("grade", engine?.modelId ?? null);
  // The latest settings, for async work started from an older render.
  const latest = useRef(settings);
  latest.current = settings;
  const changed = useRef(onChange);
  changed.current = onChange;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else changed.current?.(settings);
  }, [settings]);

  const update = useCallback((patch: Partial<Settings>) => {
    remember(patch);
    setSettings((s) => {
      const next = { ...s, ...patch };
      if (patch.rubric !== undefined && patch.rubricUnsaved === undefined)
        next.rubricUnsaved = true;
      return next;
    });
  }, []);

  const setRubric = useCallback((rubric: Rubric | null, saved = false, run?: RubricRun) => {
    setSettings((s) => ({
      ...s,
      rubric,
      rubricUnsaved: rubric != null && !saved,
      rubricRun: run ?? null,
      // A rubric written for a question brings the question along.
      question: s.question.trim() || !rubric?.question ? s.question : rubric.question,
    }));
  }, []);

  const guard = useCallback(async (firstJob: Job, work: () => Promise<void>) => {
    // A class is being graded: the page says so and keeps its buttons off.
    if (!aiLock.take("single")) return;
    cancelled.current = false;
    setJob(firstJob);
    try {
      await work();
    } finally {
      setJob(null);
      aiLock.release("single");
    }
  }, []);

  const importRubricText = useCallback(
    (text: string, name: string) =>
      guard({ kind: "extract", chars: 0 }, async () => {
        const started = Date.now();
        const rubric = await extractRubric(text, name, (chars) =>
          setJob({ kind: "extract", chars }),
        );
        if (!cancelled.current)
          setRubric(rubric, false, rubricRun("read", started, modelId.current));
      }),
    [guard, setRubric],
  );

  const importRubricFile = useCallback(
    async (path: string, name: string) => {
      // A rubric file saved by Qoreksian loads as it is, without the AI.
      if (/\.(xlsx|xls|ods)$/i.test(path)) {
        const exact = await api
          .sheetRows(path)
          .then((sheets) => rubricFromSheets(sheets, name))
          .catch(() => null);
        if (exact) {
          setRubric(exact, false);
          return;
        }
      }
      return guard({ kind: "readFile" }, async () => {
        const started = Date.now();
        const text = await api.documentText(path);
        if (cancelled.current) return;
        setJob({ kind: "extract", chars: 0 });
        const rubric = await extractRubric(text, name, (chars) =>
          setJob({ kind: "extract", chars }),
        );
        if (!cancelled.current)
          setRubric(rubric, false, rubricRun("read", started, modelId.current));
      });
    },
    [guard, setRubric],
  );

  const draft = useCallback(
    (notes: string, name: string) =>
      guard({ kind: "draft", chars: 0 }, async () => {
        const s = latest.current;
        const started = Date.now();
        const rubric = await draftRubric(
          s.question,
          notes,
          context(s).feedbackLanguage,
          name,
          (chars) => setJob({ kind: "draft", chars }),
        );
        if (!cancelled.current)
          setRubric(rubric, false, rubricRun("draft", started, modelId.current));
      }),
    [guard, setRubric],
  );

  const run = useCallback(async () => {
    const s = latest.current;
    const snapshot = { question: s.question, answer: s.answer, studentName: s.studentName };
    const keywords = s.keywords.filter((k) => k.trim());
    const started = Date.now();
    let last = started;
    const key = speedKey(modelId.current, s.style, s.consistency);
    const runInfo = (): GradeRun => ({
      ms: Date.now() - started,
      modelId: modelId.current,
      style: s.style,
      consistency: s.mode === "rubric" && s.consistency,
    });
    if (s.mode === "feedbackOnly") {
      setResult(null);
      await guard({ kind: "feedback", chars: 0 }, async () => {
        const outcome = await feedbackOnly({
          ctx: context(s),
          answer: s.answer,
          keywords,
          onText: (chars) => setJob({ kind: "feedback", chars }),
        });
        setResult({ kind: "feedbackOnly", ...snapshot, ...outcome, run: runInfo() });
      });
      return;
    }
    const rubric = s.rubric;
    if (!rubric) return;
    const base: GradeResult = {
      kind: "rubric",
      ...snapshot,
      rubric,
      criteria: [],
      keywords: [],
      complete: false,
      finalScore: "",
      teacherNote: "",
    };
    setResult(base);
    await guard(
      { kind: "grade", index: 0, total: rubric.criteria.length, pass: 1, chars: 0 },
      async () => {
        const outcome = await gradeAnswer({
          ctx: context(s),
          rubric,
          answer: s.answer,
          keywords,
          consistency: s.consistency,
          onProgress: (p) => setJob({ kind: "grade", ...p }),
          onCriterion: (g) => {
            const now = Date.now();
            if (!("error" in g)) recordCriterionTime(key, now - last);
            last = now;
            setResult((r) => (r?.kind === "rubric" ? { ...r, criteria: [...r.criteria, g] } : r));
          },
          isCancelled: () => cancelled.current,
        });
        setResult((r) =>
          r?.kind === "rubric"
            ? {
                ...r,
                keywords: outcome.keywords,
                complete: outcome.criteria.length === rubric.criteria.length,
                run: runInfo(),
              }
            : r,
        );
      },
    );
  }, [guard]);

  const cancel = useCallback(async () => {
    cancelled.current = true;
    await cancelAi();
  }, []);

  const updateGrade = useCallback((criterionId: string, patch: Partial<CriterionGrade>) => {
    setResult((r) =>
      r?.kind === "rubric"
        ? {
            ...r,
            criteria: r.criteria.map((g) =>
              g.criterionId === criterionId && !("error" in g) ? { ...g, ...patch } : g,
            ),
          }
        : r,
    );
  }, []);

  const value = useMemo(
    () => ({
      settings,
      update,
      setRubric,
      job,
      result,
      setResult,
      updateGrade,
      importRubricFile,
      importRubricText,
      draftRubric: draft,
      run,
      cancel,
    }),
    [
      settings,
      update,
      setRubric,
      job,
      result,
      updateGrade,
      importRubricFile,
      importRubricText,
      draft,
      run,
      cancel,
    ],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useGrading() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useGrading must be used inside <GradingProvider>");
  return ctx;
}
