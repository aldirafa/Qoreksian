import { describe, expect, it } from "vitest";
import { fileKind, groupFiles, matchStudent, parseFileName } from "./file-import";
import { newStudent } from "./task";

describe("answer file names", () => {
  it("finds the no. absen, NIS, name and page", () => {
    expect(parseFileName("01 Budi Santoso hal 2.jpg")).toEqual({
      label: "Budi Santoso",
      number: "1",
      nis: null,
      page: 2,
    });
    expect(parseFileName("0012345678_Siti_Aminah.docx")).toEqual({
      label: "Siti Aminah",
      number: null,
      nis: "0012345678",
      page: null,
    });
    expect(parseFileName("Rina (3).jpeg").page).toBe(3);
    expect(parseFileName("Rina-2.png")).toMatchObject({ label: "Rina", page: 2 });
    expect(parseFileName("IMG_20261223_0915.jpg").label).toBe("IMG 20261223 0915");
    expect(parseFileName("Ahmad Dhani page2.pdf")).toMatchObject({ label: "Ahmad Dhani", page: 2 });
    expect(parseFileName("07.jpg")).toMatchObject({ label: "", number: "7", page: null });
  });

  it("tells typed answers from photos", () => {
    expect(fileKind("a.DOCX")).toBe("text");
    expect(fileKind("a.pdf")).toBe("pdf");
    expect(fileKind("a.HEIC")).toBe(null);
    expect(fileKind("a.jpg")).toBe("photo");
  });

  const students = [
    newStudent({ name: "BUDI SANTOSO", number: "1", nis: "0012" }),
    newStudent({ name: "Budi Hartono", number: "2" }),
    newStudent({ name: "Siti Aminah", number: "3" }),
  ];

  it("matches students by NIS, name, first words or no. absen", () => {
    const m = (n: string) => matchStudent(parseFileName(n), students)?.name ?? null;
    expect(m("budi santoso.jpg")).toBe("BUDI SANTOSO");
    expect(m("Budi S.jpg")).toBe("BUDI SANTOSO");
    expect(m("Budi.jpg")).toBe(null); // two Budis
    expect(m("siti.docx")).toBe("Siti Aminah");
    expect(m("02.jpg")).toBe("Budi Hartono");
    expect(m("Nama Lain.jpg")).toBe(null);
  });

  it("groups pages per student in page order, new students last", () => {
    const groups = groupFiles(
      [
        "/x/Rina 2.jpg",
        "/x/siti hal 2.jpg",
        "C:\\x\\siti hal 1.jpg",
        "/x/Rina 1.jpg",
        "/x/01 Budi Santoso.docx",
      ],
      students,
    );
    expect(groups.map((g) => [g.name, g.studentId !== null, g.paths])).toEqual([
      ["BUDI SANTOSO", true, ["/x/01 Budi Santoso.docx"]],
      ["Siti Aminah", true, ["C:\\x\\siti hal 1.jpg", "/x/siti hal 2.jpg"]],
      ["Rina", false, ["/x/Rina 1.jpg", "/x/Rina 2.jpg"]],
    ]);
  });
});
