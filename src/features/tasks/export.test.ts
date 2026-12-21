import i18n from "i18next";
import { describe, expect, it } from "vitest";
import "@/i18n";
import type { Rubric } from "@/features/grading/rubric";
import type { ExportSheet } from "@/lib/api";
import { suggestionsText, taskSheets } from "./export";
import { newStudent, newTask } from "./task";

const rubric: Rubric = {
  id: "r",
  name: "R",
  question: "",
  criteria: [{ id: "isi", name: "Isi", description: "", maxScore: 10, levels: [] }],
};

describe("class task export", () => {
  it("writes a recap row per student and their suggestions", async () => {
    await i18n.changeLanguage("id");
    const g = {
      criterionId: "isi",
      level: null,
      score: 8,
      reason: "Lengkap.",
      suggestion: "Tambahkan contoh.",
      evidence: [{ quote: "banjir", spans: [] }],
      ai: { level: null, score: 8 },
    };
    const task = newTask({
      name: "Esai",
      rubric,
      students: [
        newStudent({
          name: "Budi",
          nis: "12",
          answer: "a",
          result: { criteria: [g], keywords: [] },
          finalScore: "8,5",
        }),
        newStudent({ name: "Siti", answer: "" }),
      ],
    });
    const [recap, detail, info] = taskSheets(i18n.t, task, new Map()) as [
      ExportSheet,
      ExportSheet,
      ExportSheet,
    ];
    expect(recap.columns.map((c) => c.header)).toEqual([
      "No",
      "Nama siswa",
      "NIS/NISN",
      "Isi (10)",
      "Jumlah (maks 10)",
      "Nilai akhir",
      "Status",
      "Catatan guru",
    ]);
    expect(recap.rows[0]).toEqual([1, "Budi", "12", 8, 8, 8.5, "selesai", null]);
    expect(recap.rows[1]).toEqual([2, "Siti", null, null, null, null, "jawaban kosong", null]);
    expect(detail.rows[0]?.slice(4, 8)).toEqual([8, 10, "Lengkap.", "Tambahkan contoh."]);
    expect(info.rows[0]).toEqual(["Nama tugas", "Esai"]);
    expect(suggestionsText(i18n.t, task)).toBe("Budi\n- Isi: Tambahkan contoh.");
  });
});
