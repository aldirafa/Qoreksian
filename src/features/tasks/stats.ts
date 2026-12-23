/**
 * How often the teacher agrees with the AI, kept on this laptop as numbers only: no
 * names, answers or comments. The teacher can export it to send to the developers,
 * who cannot see it otherwise. One entry per task, kept after the task is deleted.
 */
import type { TFunction } from "i18next";
import { criterionMax, levelsAscending } from "@/features/grading/rubric";
import type { ExportSheet } from "@/lib/api";
import { gradeFor, type Task, teacherChanged } from "./task";

export type CriterionStats = {
  name: string;
  levels: number;
  maxScore: number;
  /** Grades the AI gave. */
  graded: number;
  /** Grades the teacher looked at: changed, or the student was marked checked. */
  reviewed: number;
  /** Reviewed and left as the AI gave them. */
  same: number;
  /** Reviewed and at most one level away (without levels: 10% of the maximum). */
  near: number;
  aiHigher: number;
  aiLower: number;
  /** Sum over reviewed grades of |AI score − teacher score|. */
  scoreDiff: number;
};

export type TaskStats = {
  taskId: string;
  updatedAt: number;
  modelId: string;
  style: string;
  consistency: boolean;
  calibrate: boolean;
  notes: boolean;
  students: number;
  criteria: CriterionStats[];
};

/** The numbers for one task, or null when nothing was graded yet. */
export function taskStats(task: Task, now = Date.now()): TaskStats | null {
  const rubric = task.rubric;
  if (!rubric) return null;
  const graded = task.students.filter((s) => s.result?.criteria.length);
  if (graded.length === 0) return null;
  const models = new Map<string, number>();
  for (const s of graded) {
    const id = s.result?.run?.modelId;
    if (id) models.set(id, (models.get(id) ?? 0) + 1);
  }
  const modelId = [...models].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
  const criteria = rubric.criteria.map((c): CriterionStats => {
    const max = criterionMax(c);
    const row: CriterionStats = {
      name: c.name,
      levels: levelsAscending(c).length,
      maxScore: max,
      graded: 0,
      reviewed: 0,
      same: 0,
      near: 0,
      aiHigher: 0,
      aiLower: 0,
      scoreDiff: 0,
    };
    for (const s of graded) {
      const g = gradeFor(s, c.id);
      if (!g) continue;
      row.graded += 1;
      const changed = teacherChanged(g);
      if (!changed && !s.checked) continue;
      row.reviewed += 1;
      if (!changed) row.same += 1;
      const near =
        g.level != null && g.ai.level != null
          ? Math.abs(g.level - g.ai.level) <= 1
          : Math.abs(g.score - g.ai.score) <= max * 0.1;
      if (near) row.near += 1;
      if (g.ai.score > g.score) row.aiHigher += 1;
      if (g.ai.score < g.score) row.aiLower += 1;
      row.scoreDiff += Math.abs(g.ai.score - g.score);
    }
    return row;
  });
  return {
    taskId: task.id,
    updatedAt: now,
    modelId,
    style: task.style,
    consistency: task.consistency,
    calibrate: task.calibrate !== false,
    notes: rubric.criteria.some((c) => c.notes?.trim()),
    students: graded.length,
    criteria,
  };
}

const KEY = "qoreksian.stats";

export function loadStats(): Record<string, TaskStats> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, TaskStats>;
  } catch {
    return {};
  }
}

/** Keeps the latest numbers of a task. Grading nothing yet records nothing. */
export function recordStats(task: Task) {
  const s = taskStats(task);
  if (!s) return;
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...loadStats(), [task.id]: s }));
  } catch {
    // Storage full or blocked: statistics are optional.
  }
}

export function clearStats() {
  localStorage.removeItem(KEY);
}

export type StatsSummary = { tasks: number; reviewed: number; same: number; near: number };

export function summarize(all: TaskStats[]): StatsSummary {
  let reviewed = 0;
  let same = 0;
  let near = 0;
  for (const s of all)
    for (const c of s.criteria) {
      reviewed += c.reviewed;
      same += c.same;
      near += c.near;
    }
  return { tasks: all.length, reviewed, same, near };
}

const pct = (n: number, of: number) => (of ? Math.round((n / of) * 1000) / 10 : null);

/** Two sheets: one row per task, one row per criterion. */
export function statsSheets(t: TFunction, all: TaskStats[], appVersion: string): ExportSheet[] {
  const sorted = [...all].sort((a, b) => a.updatedAt - b.updatedAt);
  const date = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const yes = (b: boolean) => (b ? t("common.yes") : t("common.no"));
  const tasks = sorted.map((s, i) => {
    const sum = summarize([s]);
    return [
      i + 1,
      date(s.updatedAt),
      s.modelId,
      s.style,
      yes(s.consistency),
      yes(s.calibrate),
      yes(s.notes),
      s.students,
      s.criteria.length,
      sum.reviewed,
      pct(sum.same, sum.reviewed),
      pct(sum.near, sum.reviewed),
    ];
  });
  const criteria = sorted.flatMap((s, i) =>
    s.criteria.map((c) => [
      i + 1,
      c.name,
      c.levels,
      c.maxScore,
      c.graded,
      c.reviewed,
      c.same,
      c.near,
      c.aiHigher,
      c.aiLower,
      c.reviewed ? Math.round((c.scoreDiff / c.reviewed) * 100) / 100 : null,
    ]),
  );
  const col = (key: string, width = 12) => ({ header: t(`stats.col.${key}`), width });
  return [
    {
      name: t("stats.sheetTasks"),
      columns: [
        col("task", 8),
        col("date"),
        col("model", 24),
        col("style"),
        col("consistency"),
        col("calibrate"),
        col("notes"),
        col("students"),
        col("criteria"),
        col("reviewed"),
        col("samePct"),
        col("nearPct"),
      ],
      rows: tasks,
    },
    {
      name: t("stats.sheetCriteria"),
      columns: [
        col("task", 8),
        col("criterion", 30),
        col("levels"),
        col("maxScore"),
        col("graded"),
        col("reviewed"),
        col("same"),
        col("near"),
        col("aiHigher"),
        col("aiLower"),
        col("meanDiff"),
      ],
      rows: criteria,
    },
    {
      name: t("stats.sheetInfo"),
      columns: [
        { header: t("rubricFile.item"), width: 24 },
        { header: t("rubricFile.value"), width: 80 },
      ],
      rows: [
        [t("stats.info.app"), appVersion],
        [t("stats.info.exported"), new Date().toISOString()],
        [t("stats.info.privacy"), t("stats.privacy")],
      ],
    },
  ];
}
