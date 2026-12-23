import { describe, expect, it } from "vitest";
import { newStudent, newTask, readable, studentStatus } from "./task";
import { cleanTranscript, joinPages, transcribePrompt, unreadableCount } from "./transcribe";

describe("reading handwriting", () => {
  it("asks for the words as written, typos included", () => {
    const p = transcribePrompt({ language: "Bahasa Indonesia", page: 2, pages: 3 });
    expect(p).toContain("halaman 2 dari 3");
    expect(p).toContain("kesalahan ejaan");
    expect(p).toContain("[?]");
  });

  it("cleans the reply: fences, quotes and line breaks inside paragraphs", () => {
    expect(cleanTranscript("```\nSatu baris\nlanjut.\n\nParagraf dua.\n```")).toBe(
      "Satu baris lanjut.\n\nParagraf dua.",
    );
    expect(cleanTranscript('"Jawaban saya."')).toBe("Jawaban saya.");
    expect(joinPages([" halaman satu ", "", "halaman dua"])).toBe("halaman satu\n\nhalaman dua");
    expect(unreadableCount("kata [?] dan [?]")).toBe(2);
  });

  it("grades a handwritten answer only after the teacher checks the transcript", () => {
    const task = newTask();
    const s = newStudent({ pages: [{ id: "p", source: "a.jpg" }] });
    expect(readable(s)).toBe(true);
    expect(studentStatus(task, s)).toBe("toRead");
    const read = { ...s, answer: "teks", transcript: "read" as const };
    expect(readable(read)).toBe(false);
    expect(studentStatus(task, read)).toBe("readCheck");
    expect(studentStatus(task, { ...read, transcript: "checked" })).toBe("pending");
  });
});
