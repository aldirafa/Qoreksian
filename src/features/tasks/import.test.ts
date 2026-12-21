import { describe, expect, it } from "vitest";
import { applyImport, columnLetter, guessColumns, headings, planImport, readRows } from "./import";
import { newStudent } from "./task";

const form = [
  ["Timestamp", "Email Address", "Nama Lengkap", "NIS", "Jelaskan dampak penebangan hutan!"],
  [
    "2026/12/01 08:00",
    "a@x.id",
    "Budi Santoso",
    "0012",
    "Hutan ditebang menyebabkan banjir dan erosi.",
  ],
  ["2026/12/01 08:05", "b@x.id", "Siti", "0013", ""],
  ["2026/12/01 08:06", "c@x.id", "budi  santoso", "0012", "Jawaban kedua yang panjang sekali."],
  ["2026/12/01 08:07", "d@x.id", "", "", "Tanpa nama"],
];

describe("importing answers", () => {
  it("names columns like Excel", () => {
    expect([0, 25, 26, 27].map(columnLetter)).toEqual(["A", "Z", "AA", "AB"]);
    expect(
      headings(
        [
          ["Nama", ""],
          ["a", "b", "c"],
        ],
        true,
        "Kolom",
      ),
    ).toEqual(["Nama", "Kolom B", "Kolom C"]);
  });

  it("guesses name, NIS and the answer column of a Google Form", () => {
    const heads = headings(form, true, "Kolom");
    expect(guessColumns(heads, form.slice(1))).toEqual({ name: 2, nis: 3, number: -1, answer: 4 });
  });

  it("prefers the columns picked last time", () => {
    const heads = ["Nama", "Nama panggilan", "Jawaban 1", "Jawaban 2"];
    const body = [["A", "a", "pendek", "jawaban yang lebih panjang"]];
    expect(guessColumns(heads, body, { name: "Nama panggilan", answer: "Jawaban 1" })).toEqual({
      name: 1,
      nis: -1,
      number: -1,
      answer: 2,
    });
  });

  it("flags empty, duplicate and nameless rows", () => {
    const rows = readRows(form.slice(1), { name: 2, nis: 3, number: -1, answer: 4 });
    const plan = planImport(rows, []);
    expect(plan.added.map((s) => s.name)).toEqual(["Budi Santoso", "Siti", "budi santoso"]);
    expect(plan.empty.map((r) => r.name)).toEqual(["Siti"]);
    expect(plan.duplicates).toEqual(["budi santoso"]);
    expect(plan.noName).toHaveLength(1);
  });

  it("fills answers of students from a class list by NIS, then by name", () => {
    const listed = [
      newStudent({ name: "BUDI SANTOSO", nis: "0012" }),
      newStudent({ name: "Siti", nis: "" }),
      newStudent({ name: "Andi", answer: "sudah ada" }),
    ];
    const rows = [
      { name: "Budi S.", nis: "0012", number: "", answer: "jawaban budi" },
      { name: "siti", nis: "", number: "", answer: "jawaban siti" },
      { name: "Andi", nis: "", number: "", answer: "jawaban baru" },
      { name: "Rina", nis: "", number: "", answer: "jawaban rina" },
    ];
    const plan = planImport(rows, listed);
    expect(plan.filled.map((f) => f.student.name)).toEqual(["BUDI SANTOSO", "Siti"]);
    expect(plan.kept.map((r) => r.name)).toEqual(["Andi"]);
    const after = applyImport(listed, plan);
    expect(after.map((s) => [s.name, s.answer])).toEqual([
      ["BUDI SANTOSO", "jawaban budi"],
      ["Siti", "jawaban siti"],
      ["Andi", "sudah ada"],
      ["Rina", "jawaban rina"],
    ]);
  });
});
