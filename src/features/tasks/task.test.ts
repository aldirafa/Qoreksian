import { describe, expect, it } from "vitest";
import type { CriterionGrade } from "@/features/grading/grade";
import type { Rubric } from "@/features/grading/rubric";
import { friendlyName } from "./queue";
import { taskStats } from "./stats";
import {
  calibrationCount,
  calibrationExamples,
  criteriaLeft,
  formulaChanges,
  formulaScore,
  newStudent,
  newTask,
  parseScore,
  scoreTotal,
  studentStatus,
  tasksToClean,
  withDefaults,
} from "./task";

const level = (s: number) => ({
  id: `l${s}`,
  label: "",
  description: `d${s}`,
  minScore: s,
  maxScore: s,
});
const rubric: Rubric = {
  id: "r",
  name: "R",
  question: "",
  criteria: [
    { id: "isi", name: "Isi", description: "", maxScore: 0, levels: [1, 2, 3, 4].map(level) },
    { id: "bahasa", name: "Bahasa", description: "", maxScore: 4, levels: [] },
  ],
};

function grade(
  criterionId: string,
  score: number,
  extra: Partial<CriterionGrade> = {},
): CriterionGrade {
  return {
    criterionId,
    level: null,
    score,
    reason: "",
    suggestion: "",
    evidence: [],
    ai: { level: null, score },
    ...extra,
  };
}

describe("calibration examples", () => {
  const ans = (name: string, g: CriterionGrade, checked = false) =>
    newStudent({
      name,
      answer: `jawaban ${name}`,
      checked,
      result: { criteria: [g], keywords: [] },
    });
  const changed = (score: number) =>
    grade("isi", score, { level: score, ai: { level: score + 1, score: score + 1 } });
  const asIs = (score: number) =>
    grade("isi", score, { level: score, ai: { level: score, score } });

  it("prefers grades the teacher changed, then checked ones, at different levels", () => {
    const task = newTask({
      rubric,
      calibrate: true,
      students: [
        ans("a", asIs(3)), // not checked: never an example
        ans("b", asIs(2), true),
        ans("c", changed(1)),
        ans("d", changed(1)),
        ans("e", asIs(4), true),
      ],
    });
    const self = task.students[4]?.id ?? "";
    expect(calibrationExamples({ ...task, calibrate: undefined }, "isi", self)).toEqual([]);
    expect(calibrationExamples(task, "isi", self).map((e) => e.answer)).toEqual([
      "jawaban c",
      "jawaban b",
    ]);
    expect(calibrationExamples(task, "bahasa", self)).toEqual([]);
    expect(calibrationExamples({ ...task, calibrate: false }, "isi", self)).toEqual([]);
    expect(calibrationCount(task)).toBe(4);
  });
});

describe("class tasks", () => {
  const task = newTask({ rubric });

  it("tells where each student stands", () => {
    const s = (init: Parameters<typeof newStudent>[0]) => studentStatus(task, newStudent(init));
    expect(s({ answer: " " })).toBe("empty");
    expect(s({ answer: "x".repeat(20_000) })).toBe("tooLong");
    expect(s({ answer: "jawaban" })).toBe("pending");
    const half = { criteria: [grade("isi", 3)], keywords: [] };
    expect(s({ answer: "jawaban", result: half })).toBe("pending");
    const full = { criteria: [grade("isi", 3), grade("bahasa", 4)], keywords: [] };
    expect(s({ answer: "jawaban", result: full })).toBe("done");
    expect(s({ answer: "jawaban", result: full, checked: true })).toBe("checked");
    const failed = {
      criteria: [grade("isi", 3), { criterionId: "bahasa", error: "invalid JSON" }],
      keywords: [],
    };
    expect(s({ answer: "jawaban", result: failed })).toBe("needsCheck");
    const unsure = {
      criteria: [grade("isi", 3, { secondOpinion: { level: 2, score: 2 } }), grade("bahasa", 4)],
      keywords: [],
    };
    expect(s({ answer: "jawaban", result: unsure })).toBe("needsCheck");
    const badQuote = {
      criteria: [grade("isi", 3, { evidence: [{ quote: "x", spans: null }] }), grade("bahasa", 4)],
      keywords: [],
    };
    expect(s({ answer: "jawaban", result: badQuote })).toBe("needsCheck");
  });

  it("regrades only criteria without a usable grade", () => {
    const s = newStudent({
      answer: "a",
      result: { criteria: [grade("isi", 3), { criterionId: "bahasa", error: "x" }], keywords: [] },
    });
    expect(criteriaLeft(task, s).map((c) => c.id)).toEqual(["bahasa"]);
    expect(scoreTotal(task, s)).toEqual({ total: 3, max: 8 });
  });

  it("computes final scores and keeps the teacher's own", () => {
    const f = { scale: 100, rounding: "round" as const, decimals: 0 };
    expect(formulaScore(7, 8, f)).toBe(88);
    expect(formulaScore(7, 8, { ...f, rounding: "floor" })).toBe(87);
    expect(formulaScore(7, 8, { ...f, scale: 10, decimals: 1 })).toBe(8.8);
    // 0.29 × 100 is 28.999999999999996 in floating point.
    expect(formulaScore(29, 100, { ...f, rounding: "floor" })).toBe(29);
    expect(formulaScore(1, 0, f)).toBe(0);

    const full = { criteria: [grade("isi", 3), grade("bahasa", 4)], keywords: [] };
    const t2 = newTask({
      rubric,
      students: [
        newStudent({ name: "A", answer: "a", result: full }),
        newStudent({
          name: "B",
          answer: "b",
          result: full,
          finalScore: "90",
          finalScoreManual: true,
        }),
        newStudent({ name: "C", answer: "c" }),
      ],
    });
    expect(formulaChanges(t2, f, false, "id").map((c) => [c.student.name, c.after])).toEqual([
      ["A", "88"],
    ]);
    expect(formulaChanges(t2, f, true, "id")).toHaveLength(2);
    expect(formulaChanges(t2, { ...f, scale: 10, decimals: 1 }, false, "id")[0]?.after).toBe("8,8");
    expect(parseScore("8,5")).toBe(8.5);
    expect(parseScore("85")).toBe(85);
    expect(parseScore("B+")).toBeNull();
  });

  it("deletes only old tasks with nothing left to grade", () => {
    const day = 24 * 60 * 60 * 1000;
    const now = 100 * day;
    const old = newTask({ openedAt: now - 40 * day });
    const recent = newTask({ openedAt: now - 10 * day });
    const waiting = newTask({ openedAt: now - 40 * day, queue: ["s1"] });
    expect(tasksToClean([old, recent, waiting], 30, now)).toEqual([old]);
  });

  it("writes capitalized names the way people read them", () => {
    expect(friendlyName("BUDI  SANTOSO")).toBe("Budi Santoso");
    expect(friendlyName("Siti Nur'aini")).toBe("Siti Nur'aini");
    expect(friendlyName("ANDI O'NEIL-PUTRA")).toBe("Andi O'Neil-Putra");
  });
});

describe("accuracy statistics", () => {
  it("counts only grades the teacher changed or checked, as numbers", () => {
    const g = (score: number, ai: number) =>
      grade("isi", score, { level: score, ai: { level: ai, score: ai } });
    const s = (gr: CriterionGrade, checked: boolean) =>
      newStudent({
        name: "Rahasia",
        answer: "jawaban rahasia",
        checked,
        result: { criteria: [gr], keywords: [] },
      });
    const task = newTask({
      rubric: { ...rubric, criteria: [{ ...rubric.criteria[0], notes: "x" } as never] },
      students: [s(g(3, 3), true), s(g(2, 4), false), s(g(3, 2), false), s(g(4, 4), false)],
    });
    const st = taskStats(task, 0);
    expect(st?.criteria[0]).toMatchObject({
      graded: 4,
      reviewed: 3,
      same: 1,
      near: 2,
      aiHigher: 1,
      aiLower: 1,
      scoreDiff: 3,
    });
    expect(st?.notes).toBe(true);
    expect(JSON.stringify(st)).not.toContain("Rahasia");
    expect(JSON.stringify(st)).not.toContain("jawaban");
    expect(taskStats(newTask({ rubric }))).toBeNull();
  });
});

describe("older saved tasks", () => {
  it("get the fields added later", () => {
    const old = { ...newTask({ name: "Lama" }), students: [{ id: "s", name: "A", answer: "x" }] };
    const t = withDefaults(old as never);
    expect(t.name).toBe("Lama");
    expect(t.students[0]).toMatchObject({
      id: "s",
      finalScore: "",
      teacherNote: "",
      number: "",
      checked: false,
    });
  });
});
