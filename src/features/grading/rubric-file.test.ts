import i18n from "i18next";
import { describe, expect, it } from "vitest";
import "@/i18n";
import type { ExportSheet, SheetRows } from "@/lib/api";
import type { Rubric, RubricCriterion } from "./rubric";
import { RUBRIC_FILE_MARK, rubricFromSheets, rubricSheets, rubricText } from "./rubric-file";

const isi: RubricCriterion = {
  id: "a",
  name: "Isi",
  description: "Ketepatan isi",
  notes: "Contoh rekaan dihitung bukti lemah.",
  maxScore: 0,
  levels: [
    { id: "1", label: "Kurang", description: "Tidak relevan", minScore: 1, maxScore: 1 },
    { id: "2", label: "Baik", description: "Dua dampak; jelas", minScore: 2, maxScore: 3.5 },
  ],
};
const bahasa: RubricCriterion = {
  id: "b",
  name: "Bahasa",
  description: "",
  maxScore: 10,
  levels: [],
};
const rubric: Rubric = {
  id: "r",
  name: "Esai IPS",
  question: "Jelaskan dampak penebangan liar!",
  criteria: [isi, bahasa],
};

/** What sheet_rows gives back for a written sheet: text cells, empty rows dropped. */
function asRead(sheets: ExportSheet[]): SheetRows[] {
  return sheets.map((s) => ({
    name: s.name,
    rows: [s.columns.map((c) => c.header), ...s.rows].map((row) =>
      row.map((cell) => (cell == null ? "" : String(cell))),
    ),
  }));
}

const strip = (r: Rubric) => ({
  name: r.name,
  question: r.question,
  criteria: r.criteria.map(({ id: _, levels, ...c }) => ({
    ...c,
    levels: levels.map(({ id: __, ...l }) => l),
  })),
});

describe("rubric file", () => {
  it("reads back exactly what it wrote, in either language", async () => {
    for (const lang of ["id", "en"]) {
      await i18n.changeLanguage(lang);
      const back = rubricFromSheets(asRead(rubricSheets(i18n.t, rubric)), "x");
      expect(back && strip(back)).toEqual(
        strip({
          ...rubric,
          criteria: [{ ...isi, maxScore: 3.5 }, bahasa],
        }),
      );
    }
  });

  it("continues a criterion on rows with a blank name and reads comma decimals", () => {
    const back = rubricFromSheets(
      [
        {
          name: "Rubrik",
          rows: [
            ["Kriteria", "", "Level", "Deskripsi", "Min", "Maks"],
            ["Isi", "", "Baik", "Lengkap", "3", "4,5"],
            ["", "", "Kurang", "Sedikit", "1", "2"],
          ],
        },
        {
          name: "Info",
          rows: [["Keterangan", "Isi"], ["Nama rubrik"], ["Soal"], ["Format", RUBRIC_FILE_MARK]],
        },
      ],
      "file",
    );
    expect(back?.name).toBe("file");
    expect(back?.criteria).toHaveLength(1);
    expect(back?.criteria[0]?.levels.map((l) => [l.minScore, l.maxScore])).toEqual([
      [3, 4.5],
      [1, 2],
    ]);
  });

  it("leaves other spreadsheets to the AI", () => {
    expect(rubricFromSheets([{ name: "Sheet1", rows: [["Kriteria", "Skor"]] }], "x")).toBeNull();
  });

  it("copies as text from the highest level down", async () => {
    await i18n.changeLanguage("id");
    const text = rubricText(i18n.t, rubric);
    expect(text).toContain("## 1. Isi (maks 3.5)");
    expect(text.indexOf("**Baik**")).toBeLessThan(text.indexOf("**Kurang**"));
    expect(text).toContain("- skor 0–10");
  });
});
