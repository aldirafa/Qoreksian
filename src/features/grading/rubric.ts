/**
 * A rubric as the teacher's file describes it: criteria, each with levels and the scores
 * the teacher wrote for them. A level may be worth one score ("Baik = 3") or a range
 * ("16-20"); a criterion without levels has only a maximum score ("Isi: maks 30").
 */

export type RubricLevel = {
  id: string;
  label: string;
  description: string;
  minScore: number;
  maxScore: number;
};

export type RubricCriterion = {
  id: string;
  name: string;
  description: string;
  /** Used when the criterion has no levels: the AI suggests a score from 0 to this. */
  maxScore: number;
  levels: RubricLevel[];
  /**
   * How the teacher reads this criterion, for the AI to follow: what the levels leave
   * unsaid ("a made-up example counts as weak evidence, level 2").
   */
  notes?: string;
};

export type Rubric = {
  id: string;
  name: string;
  /** The question the rubric was written for, if the file said. */
  question: string;
  criteria: RubricCriterion[];
  /** Set by the app when saved (ms since 1970). */
  savedAt?: number;
};

export function newId(): string {
  return crypto.randomUUID();
}

export function emptyLevel(score = 1): RubricLevel {
  return { id: newId(), label: "", description: "", minScore: score, maxScore: score };
}

export function emptyCriterion(): RubricCriterion {
  return {
    id: newId(),
    name: "",
    description: "",
    maxScore: 0,
    levels: [4, 3, 2, 1].map(emptyLevel),
  };
}

export function emptyRubric(): Rubric {
  return { id: newId(), name: "", question: "", criteria: [emptyCriterion()] };
}

/** Levels from lowest to highest score: the order they are numbered in for the AI. */
export function levelsAscending(c: RubricCriterion): RubricLevel[] {
  return [...c.levels].sort((a, b) => a.minScore - b.minScore || a.maxScore - b.maxScore);
}

/** The highest score a criterion can get. */
export function criterionMax(c: RubricCriterion): number {
  return c.levels.length ? Math.max(...c.levels.map((l) => l.maxScore)) : c.maxScore;
}

export function rubricMax(r: Rubric): number {
  return r.criteria.reduce((sum, c) => sum + criterionMax(c), 0);
}

export function formatRange(min: number, max: number): string {
  return min === max ? `${min}` : `${min}–${max}`;
}

/** Problems that stop a rubric from being used for grading, as i18n keys. */
export function rubricProblems(r: Rubric): string[] {
  const problems = new Set<string>();
  if (r.criteria.length === 0) problems.add("rubric.problems.noCriteria");
  for (const c of r.criteria) {
    if (!c.name.trim()) problems.add("rubric.problems.unnamedCriterion");
    if (c.levels.length === 0 && !(c.maxScore > 0)) problems.add("rubric.problems.noScore");
    for (const l of c.levels) {
      if (!l.description.trim() && !l.label.trim()) problems.add("rubric.problems.emptyLevel");
      if (!Number.isFinite(l.minScore) || !Number.isFinite(l.maxScore) || l.minScore > l.maxScore)
        problems.add("rubric.problems.badRange");
    }
  }
  return [...problems];
}

/** Clamps a suggested score into the chosen level's range (or 0..max without levels). */
export function clampScore(c: RubricCriterion, level: RubricLevel | null, score: number): number {
  const [min, max] = level ? [level.minScore, level.maxScore] : [0, c.maxScore];
  if (!Number.isFinite(score)) return max;
  return Math.min(max, Math.max(min, score));
}

/** Shape the AI returns when reading or drafting a rubric (see prompts.ts). */
export type RubricDraft = {
  soal: string;
  kriteria: {
    nama: string;
    deskripsi: string;
    skorMaks: number;
    level: { nama: string; deskripsi: string; skorMin: number; skorMaks: number }[];
  }[];
};

const num = (v: number) => (Number.isFinite(v) ? v : 0);

export function rubricFromDraft(d: RubricDraft, name: string): Rubric {
  return {
    id: newId(),
    name,
    question: d.soal.trim(),
    criteria: d.kriteria.map((k) => ({
      id: newId(),
      name: k.nama.trim(),
      // Small models sometimes repeat the name or a level's description here.
      description:
        k.deskripsi.trim().toLowerCase() === k.nama.trim().toLowerCase() ||
        k.level.some((l) => l.deskripsi.trim() === k.deskripsi.trim())
          ? ""
          : k.deskripsi.trim(),
      maxScore: Math.max(0, num(k.skorMaks)),
      levels: k.level.map((l) => {
        const [a, b] = [num(l.skorMin), num(l.skorMaks)];
        return {
          id: newId(),
          label: l.nama.trim(),
          description: l.deskripsi.trim(),
          minScore: Math.min(a, b),
          maxScore: Math.max(a, b),
        };
      }),
    })),
  };
}
