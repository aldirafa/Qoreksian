import i18n from "i18next";
import { describe, expect, it } from "vitest";
import "@/i18n";
import type { CriterionGrade } from "@/features/grading/grade";
import type { Rubric } from "@/features/grading/rubric";
import {
  feedbackDoc,
  markedAnswer,
  markedRanges,
  pdfBytes,
  pdfFileNames,
  studentContent,
} from "./feedback-pdf";
import { newStudent, newTask } from "./task";

const rubric: Rubric = {
  id: "r",
  name: "R",
  question: "",
  criteria: [
    {
      id: "isi",
      name: "Isi",
      description: "",
      maxScore: 0,
      levels: [
        { id: "a", label: "Kurang", description: "Satu dampak", minScore: 1, maxScore: 1 },
        {
          id: "b",
          label: "Baik",
          description: "Dua dampak dengan contoh",
          minScore: 2,
          maxScore: 2,
        },
      ],
    },
  ],
};
const answer = "Hutan ditebang. Banjir datang. Hewan pergi.";
const grade: CriterionGrade = {
  criterionId: "isi",
  level: 2,
  score: 2,
  reason: "RAHASIA-GURU",
  suggestion: "Tambahkan data.",
  evidence: [
    { quote: "Banjir datang.", spans: [{ start: 16, end: 30 }] },
    { quote: "datang. Hewan", spans: [{ start: 23, end: 36 }] },
    { quote: "tidak ada", spans: null },
  ],
  ai: { level: 2, score: 2 },
};
const student = newStudent({
  name: "Budi",
  nis: "123",
  answer,
  teacherNote: "Bagus!",
  result: { criteria: [grade], keywords: [] },
});
const task = newTask({ name: "Ulangan", question: "Jelaskan!", rubric, students: [student] });

describe("feedback PDF", () => {
  it("merges overlapping evidence and highlights it in the answer", () => {
    expect(markedRanges(student)).toEqual([{ start: 16, end: 36 }]);
    expect(markedAnswer(answer, markedRanges(student))).toEqual([
      { text: "Hutan ditebang. " },
      { text: "Banjir datang. Hewan", background: "#fde68a" },
      { text: " pergi." },
    ]);
  });

  it("shows what is for the student, never the AI's reason for the teacher", async () => {
    await i18n.changeLanguage("id");
    const text = JSON.stringify(studentContent(i18n.t, task, student, "1 Jan"));
    for (const s of [
      "Budi",
      "Baik",
      "2 / 2",
      "Dua dampak dengan contoh",
      "Tambahkan data.",
      "Bagus!",
    ])
      expect(text).toContain(s);
    expect(text).not.toContain("RAHASIA-GURU");
  });

  it("makes a real PDF with a page per student", async () => {
    const doc = feedbackDoc(i18n.t, task, [student, { ...student, id: "2", name: "Sari" }], "x");
    const bytes = await pdfBytes(doc);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    expect(new TextDecoder("latin1").decode(bytes)).toMatch(/\/Count 2\b/);
  });

  it("names files by number and name, unique and safe", () => {
    const s = (name: string, number = "") => newStudent({ name, number });
    expect(pdfFileNames([s("Budi", "3"), s("A/B: C?"), s("Budi", "3"), s("")], "Siswa")).toEqual([
      "03 Budi.pdf",
      "02 AB C.pdf",
      "03 Budi (2).pdf",
      "04 Siswa.pdf",
    ]);
  });
});
