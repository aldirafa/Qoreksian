import { describe, expect, it } from "vitest";
import { rubricFromDraft } from "./rubric";

const level = (deskripsi: string, skor: number) => ({
  nama: "",
  deskripsi,
  skorMin: skor,
  skorMaks: skor,
});

describe("rubricFromDraft", () => {
  it("drops criterion descriptions that only repeat the name or a level", () => {
    const r = rubricFromDraft(
      {
        soal: " Soal ",
        kriteria: [
          { nama: "Isi", deskripsi: "isi", skorMaks: 4, level: [level("Lengkap", 4)] },
          { nama: "Bahasa", deskripsi: "Rapi", skorMaks: 4, level: [level("Rapi", 4)] },
          { nama: "Gagasan", deskripsi: "Ide orisinal", skorMaks: 4, level: [level("Baru", 4)] },
        ],
      },
      "Rubrik",
    );
    expect(r.question).toBe("Soal");
    expect(r.criteria.map((c) => c.description)).toEqual(["", "", "Ide orisinal"]);
  });
});
