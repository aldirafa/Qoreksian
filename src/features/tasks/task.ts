/**
 * A class task: one question, one rubric and grading options, and every student's
 * answer and result. Saved on this laptop so grading can go on after the app is closed.
 */
import type { CriterionGrade, GradeOutcome, KeywordHit } from "@/features/grading/grade";
import type { GradeExample } from "@/features/grading/prompts";
import { criterionMax, newId, type Rubric } from "@/features/grading/rubric";
import type { GradeRun } from "@/features/grading/session";
import { type AddressChoice, type FeedbackStyle, preferences } from "@/lib/preferences";
import type { AnswerPage } from "./pages";

export type StudentResult = {
  criteria: GradeOutcome["criteria"];
  keywords: KeywordHit[];
  /** How long the AI took in all, and with which model and options. */
  run?: GradeRun;
};

export type Student = {
  id: string;
  name: string;
  /** NIS or NISN, to match the student in e-Rapor. */
  nis: string;
  /** No. absen. */
  number: string;
  /**
   * The answer as text: typed, from a file, or the transcript of `pages`, which the
   * teacher checks before it is graded.
   */
  answer: string;
  /** Photos or scanned pages of a handwritten answer, in order. */
  pages?: AnswerPage[];
  /** The transcript of the pages: read by the AI, then checked by the teacher. */
  transcript?: "read" | "checked";
  result: StudentResult | null;
  finalScore: string;
  /** The teacher typed the final score, so the formula leaves it alone. */
  finalScoreManual: boolean;
  teacherNote: string;
  /** The teacher has looked at the result. */
  checked: boolean;
};

export type Rounding = "round" | "floor" | "ceil";

/** Final score = total ÷ max × scale, rounded. */
export type FinalScoreFormula = { scale: number; rounding: Rounding; decimals: number };

export type Task = {
  id: string;
  name: string;
  question: string;
  essayLanguage: string;
  feedbackLanguage: string;
  rubric: Rubric | null;
  /** The rubric came from the AI or was changed, and is not in the saved rubrics. */
  rubricUnsaved?: boolean;
  style: FeedbackStyle;
  address: AddressChoice;
  customAddress: string;
  keywords: string[];
  consistency: boolean;
  /**
   * Show the AI answers the teacher already graded or checked in this task, so it
   * follows the teacher's reading of the rubric. Off unless the teacher turns it on:
   * it did not help in the benchmark (eval/RESULTS.md), so it is a trial for now.
   */
  calibrate?: boolean;
  students: Student[];
  /** Students still to be graded, in order. Null when no grading is waiting. */
  queue: string[] | null;
  /** The formula last used to fill final scores. */
  formula: FinalScoreFormula | null;
  /** The last grading run that finished: how many students, how long, which model. */
  lastRun?: GradeRun & { students: number; finishedAt: number };
  createdAt: number;
  /** Last time the teacher opened the task, for deleting old tasks. */
  openedAt: number;
  /** Set by the app when saved. */
  savedAt?: number;
};

/** Longest answer graded. The model reads 8192 tokens; the rubric and reply need room. */
export const MAX_ANSWER_CHARS = 12_000;

export function newTask(init: Partial<Task> = {}): Task {
  const now = Date.now();
  return {
    id: newId(),
    name: "",
    question: "",
    essayLanguage: preferences.essayLanguage(),
    feedbackLanguage: preferences.feedbackLanguage(),
    rubric: null,
    style: preferences.feedbackStyle(),
    address: preferences.address(),
    customAddress: preferences.customAddress(),
    keywords: [],
    consistency: preferences.consistency(),
    students: [],
    queue: null,
    formula: null,
    createdAt: now,
    openedAt: now,
    ...init,
  };
}

export function newStudent(init: Partial<Student> = {}): Student {
  return {
    id: newId(),
    name: "",
    nis: "",
    number: "",
    answer: "",
    result: null,
    finalScore: "",
    finalScoreManual: false,
    teacherNote: "",
    checked: false,
    ...init,
  };
}

/**
 * A task as saved by any app version: fields added later get their defaults, so older
 * tasks (e.g. students without a final score) work everywhere.
 */
export function withDefaults(saved: Task): Task {
  return {
    ...newTask(),
    ...saved,
    students: (saved.students ?? []).map((s) => ({ ...newStudent(), ...s })),
  };
}

/** The grade for a criterion, if the AI gave a usable one. */
export function gradeFor(s: Student, criterionId: string): CriterionGrade | null {
  const g = s.result?.criteria.find((x) => x.criterionId === criterionId);
  return g && !("error" in g) ? g : null;
}

/** Criteria still to grade for a student: never graded, or the AI failed on them. */
export function criteriaLeft(task: Task, s: Student) {
  return (task.rubric?.criteria ?? []).filter((c) => !gradeFor(s, c.id));
}

export type StudentStatus =
  "toRead" | "readCheck" | "empty" | "tooLong" | "pending" | "needsCheck" | "done" | "checked";

/** Handwritten pages the AI has not read yet. */
export function readable(s: Student) {
  return (s.pages?.length ?? 0) > 0 && s.transcript === undefined;
}

export function studentStatus(task: Task, s: Student): StudentStatus {
  if (s.pages?.length && s.transcript !== "checked")
    return s.transcript === "read" ? "readCheck" : "toRead";
  if (!s.answer.trim()) return "empty";
  if (s.answer.length > MAX_ANSWER_CHARS) return "tooLong";
  const criteria = task.rubric?.criteria ?? [];
  const results = s.result?.criteria ?? [];
  const missing = criteria.some((c) => !results.some((g) => g.criterionId === c.id));
  if (!s.result || missing) return "pending";
  if (s.checked) return "checked";
  const risky = results.some(
    (g) => "error" in g || g.secondOpinion || g.evidence.some((e) => !e.spans),
  );
  return risky ? "needsCheck" : "done";
}

/** Students that can be queued: an answer the AI can read, and criteria left to grade. */
export function gradable(task: Task, s: Student) {
  const status = studentStatus(task, s);
  if (status === "empty" || status === "tooLong" || status === "toRead" || status === "readCheck")
    return false;
  return criteriaLeft(task, s).length > 0;
}

export function scoreTotal(task: Task, s: Student) {
  let total = 0;
  let max = 0;
  for (const c of task.rubric?.criteria ?? []) {
    max += criterionMax(c);
    total += gradeFor(s, c.id)?.score ?? 0;
  }
  return { total, max };
}

/** Every criterion has a usable grade. */
export function fullyGraded(task: Task, s: Student) {
  const criteria = task.rubric?.criteria ?? [];
  return criteria.length > 0 && criteria.every((c) => gradeFor(s, c.id));
}

/** Names compared loosely: case and extra spaces do not matter. */
export function sameName(a: string, b: string) {
  const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLocaleLowerCase("id");
  return norm(a) !== "" && norm(a) === norm(b);
}

// --------------------------------------------------------------- calibration

/** The teacher changed the AI's level or score. */
export function teacherChanged(g: CriterionGrade) {
  return g.level !== g.ai.level || g.score !== g.ai.score;
}

/** How many example answers the AI sees per criterion: more makes grading slower. */
export const MAX_EXAMPLES = 2;

/**
 * Answers to show the AI as examples for one criterion: grades the teacher changed come
 * first (they say most about the teacher's reading), then grades the teacher checked.
 * Different levels are preferred, so two examples are not two of the same.
 */
export function calibrationExamples(
  task: Task,
  criterionId: string,
  exceptStudentId: string,
  max = MAX_EXAMPLES,
): GradeExample[] {
  if (task.calibrate !== true) return [];
  const pool = task.students.flatMap((s) => {
    if (s.id === exceptStudentId || !s.answer.trim()) return [];
    const g = gradeFor(s, criterionId);
    if (!g) return [];
    const changed = teacherChanged(g);
    return changed || s.checked ? [{ s, g, changed }] : [];
  });
  // Stable order: changed first, then by position in the class list.
  pool.sort((a, b) => Number(b.changed) - Number(a.changed));
  const picked: typeof pool = [];
  for (const p of pool) {
    if (picked.length >= max) break;
    if (!picked.some((x) => x.g.level === p.g.level && x.g.score === p.g.score)) picked.push(p);
  }
  for (const p of pool) {
    if (picked.length >= max) break;
    if (!picked.includes(p)) picked.push(p);
  }
  return picked.map(({ s, g }) => ({ answer: s.answer, level: g.level, score: g.score }));
}

/** How many answers the AI can learn from in this task: changed or checked by the teacher. */
export function calibrationCount(task: Task) {
  return task.students.filter((s) =>
    (task.rubric?.criteria ?? []).some((c) => {
      const g = gradeFor(s, c.id);
      return g && (s.checked || teacherChanged(g));
    }),
  ).length;
}

// --------------------------------------------------------------- final score

export const DEFAULT_FORMULA: FinalScoreFormula = { scale: 100, rounding: "round", decimals: 0 };

export function formulaScore(total: number, max: number, f: FinalScoreFormula): number {
  if (!(max > 0)) return 0;
  const factor = 10 ** f.decimals;
  // toFixed first, so 84.99999999 from floating point does not round down.
  const raw = Number(((total / max) * f.scale * factor).toFixed(6));
  return Math[f.rounding](raw) / factor;
}

/** Writes a score the way Indonesian teachers read it: 85 or 8,5. */
export function formatScore(n: number, language: string) {
  return n.toLocaleString(language === "en" ? "en" : "id", { maximumFractionDigits: 2 });
}

/** A typed final score as a number ("8,5" or "8.5"), or null if it is not one. */
export function parseScore(text: string): number | null {
  const t = text.trim().replace(",", ".");
  if (!t || !/^-?\d+(\.\d+)?$/.test(t)) return null;
  return Number(t);
}

export type FormulaChange = { student: Student; before: string; after: string };

/** What the formula would write: graded students only, manual scores kept unless asked. */
export function formulaChanges(
  task: Task,
  f: FinalScoreFormula,
  overwriteManual: boolean,
  language: string,
): FormulaChange[] {
  return task.students
    .filter((s) => fullyGraded(task, s) && (overwriteManual || !s.finalScoreManual))
    .map((s) => {
      const { total, max } = scoreTotal(task, s);
      return {
        student: s,
        before: s.finalScore,
        after: formatScore(formulaScore(total, max, f), language),
      };
    });
}

// ------------------------------------------------------------------ cleanup

const DAY = 24 * 60 * 60 * 1000;

/** Tasks to delete automatically: not opened for `days`, and no grading waiting. */
export function tasksToClean(tasks: Task[], days: number, now = Date.now()): Task[] {
  return tasks.filter((t) => now - t.openedAt > days * DAY && !t.queue?.length);
}

// -------------------------------------------------------------- class lists

/** A saved class list: names and numbers only, never answers. */
export type ClassList = {
  id: string;
  name: string;
  students: { id: string; name: string; nis: string; number: string }[];
  savedAt?: number;
};

export function classFromStudents(name: string, students: Student[]): ClassList {
  return {
    id: newId(),
    name,
    students: students
      .filter((s) => s.name.trim())
      .map((s) => ({ id: newId(), name: s.name.trim(), nis: s.nis, number: s.number })),
  };
}

export function studentsFromClass(c: ClassList): Student[] {
  return c.students.map((s) => newStudent({ name: s.name, nis: s.nis, number: s.number }));
}
