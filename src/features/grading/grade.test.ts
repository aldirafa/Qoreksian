import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatRequest, ChatResult } from "@/lib/api";

const replies: string[] = [];
const requests: ChatRequest[] = [];
vi.mock("@/lib/api", () => ({
  api: {
    chat: vi.fn(async (req: ChatRequest): Promise<ChatResult> => {
      requests.push(req);
      return {
        content: replies.shift() ?? "",
        finishReason: "stop",
        wallMs: 1,
        timings: {
          promptTokens: null,
          promptMs: null,
          promptPerSecond: null,
          predictedTokens: null,
          predictedMs: null,
          predictedPerSecond: null,
        },
      };
    }),
  },
}));

const { checkEvidence, dropUnfinished, gradeAnswer, wholeSentences } = await import("./grade");
const { gradePrompt, gradeSchema } = await import("./prompts");

const ANSWER = "Hutan ditebang sehingga terjadi banjir. Hewan kehilangan rumah di Kalimantan.";

const rubric = {
  id: "r",
  name: "Uji",
  question: "Jelaskan dampak penebangan hutan!",
  criteria: [
    {
      id: "isi",
      name: "Isi",
      description: "",
      maxScore: 0,
      // Deliberately out of order: the AI sees them lowest first.
      levels: [
        { id: "a", label: "Sangat baik", description: "4 dampak", minScore: 16, maxScore: 20 },
        { id: "c", label: "Kurang", description: "tidak relevan", minScore: 0, maxScore: 9 },
        { id: "b", label: "Cukup", description: "2 dampak", minScore: 10, maxScore: 15 },
      ],
    },
    { id: "bahasa", name: "Bahasa", description: "", maxScore: 10, levels: [] },
  ],
};

const ctx = {
  question: rubric.question,
  essayLanguage: "Bahasa Indonesia",
  feedbackLanguage: "Bahasa Indonesia",
  style: "ringkas" as const,
  address: "Budi",
};

const reply = (o: object) => JSON.stringify(o);

describe("grading prompts", () => {
  it("numbers levels from the lowest score and bounds the score", () => {
    const [isi] = rubric.criteria;
    const prompt = gradePrompt(ctx, isi as never, ANSWER);
    expect(prompt).toContain('- Level 1 "Kurang" (skor 0–9): tidak relevan');
    expect(prompt).toContain('- Level 3 "Sangat baik" (skor 16–20): 4 dampak');
    expect(prompt).toContain(`<jawaban>\n${ANSWER}\n</jawaban>`);
    const schema = gradeSchema("ringkas", isi as never) as { properties: Record<string, object> };
    expect(Object.keys(schema.properties)).toEqual(["bukti", "alasan", "level", "skor", "saran"]);
    expect(schema.properties.skor).toEqual({ type: "integer", minimum: 0, maximum: 20 });
    expect(prompt).not.toContain("Catatan guru");
    expect(prompt).not.toContain("<contoh>");
  });

  it("adds the teacher's notes and graded examples before the answer", () => {
    const [isi] = rubric.criteria;
    const long = `${"kata ".repeat(300)}akhir`;
    const prompt = gradePrompt(
      ctx,
      { ...isi, notes: "Contoh rekaan = bukti lemah." } as never,
      ANSWER,
      [
        { answer: "Banjir di Jakarta 2020.", level: 3, score: 18 },
        { answer: long, level: 1, score: 5 },
      ],
    );
    expect(prompt).toContain(
      "Catatan guru tentang cara menilai kriteria ini (ikuti catatan ini): Contoh rekaan = bukti lemah.",
    );
    expect(prompt).toContain(
      '<contoh>\nBanjir di Jakarta 2020.\n</contoh>\nNilai guru: Level 3 "Sangat baik", skor 18',
    );
    expect(prompt).toContain('Nilai guru: Level 1 "Kurang", skor 5');
    expect(prompt).not.toContain("akhir");
    expect(prompt.indexOf("<contoh>")).toBeLessThan(prompt.indexOf("<jawaban>"));
  });
});

describe("checkEvidence", () => {
  it("accepts quotes whose last word was garbled by the length limit", () => {
    const [e] = checkEvidence(ANSWER, ["Hewan kehilangan rumah di Kalimantan. Lalu ora"]);
    expect(e?.spans).toBeNull();
    const [cut] = checkEvidence("Hutan ditebang sehingga terjadi banjir besar di desa itu", [
      "Hutan ditebang sehingga terjadi banjir besar di dex",
    ]);
    expect(cut?.spans).not.toBeNull();
    expect(cut?.quote).toBe("Hutan ditebang sehingga terjadi banjir besar di…");
  });
});

describe("gradeAnswer", () => {
  beforeEach(() => {
    replies.length = 0;
    requests.length = 0;
  });

  it("grades every criterion, clamps scores and checks evidence and keywords", async () => {
    replies.push(
      reply({
        bukti: ["terjadi banjir", "hewan pindah ke kota"],
        alasan: "a",
        level: 2,
        skor: 99,
        saran: "s",
      }),
      reply({ bukti: [], alasan: "b", skor: 7, saran: "t" }),
    );
    const out = await gradeAnswer({
      ctx,
      rubric,
      answer: ANSWER,
      keywords: ["banjir", "erosi"],
      consistency: false,
      onProgress: () => {},
      isCancelled: () => false,
    });
    expect(requests).toHaveLength(2);
    const [isi, bahasa] = out.criteria;
    expect(isi).toMatchObject({ level: 2, score: 15, ai: { level: 2, score: 15 } });
    expect(isi && "evidence" in isi && isi.evidence.map((e) => e.spans !== null)).toEqual([
      true,
      false,
    ]);
    expect(bahasa).toMatchObject({ level: null, score: 7 });
    expect(out.keywords.map((k) => k.spans.length)).toEqual([1, 0]);
  });

  it("flags a criterion when the second look disagrees", async () => {
    const one = { ...rubric, criteria: [rubric.criteria[0]] } as typeof rubric;
    replies.push(
      reply({ bukti: [], alasan: "a", level: 3, skor: 18, saran: "s" }),
      reply({ bukti: [], alasan: "a", level: 2, skor: 12, saran: "s" }),
    );
    const out = await gradeAnswer({
      ctx,
      rubric: one,
      answer: ANSWER,
      keywords: [],
      consistency: true,
      onProgress: () => {},
      isCancelled: () => false,
    });
    expect(requests[1]?.temperature).toBe(0.7);
    expect(out.criteria[0]).toMatchObject({ level: 3, secondOpinion: { level: 2, score: 12 } });
  });

  it("keeps going when one criterion gets an unusable answer", async () => {
    replies.push("{not json", reply({ bukti: [], alasan: "b", skor: 4, saran: "t" }));
    const out = await gradeAnswer({
      ctx,
      rubric,
      answer: ANSWER,
      keywords: [],
      consistency: false,
      onProgress: () => {},
      isCancelled: () => false,
    });
    expect(out.criteria[0]).toEqual({ criterionId: "isi", error: "invalid JSON" });
    expect(out.criteria[1]).toMatchObject({ score: 4 });
  });
});

describe("wholeSentences", () => {
  it("drops a sentence cut off at the length limit", () => {
    expect(wholeSentences("Satu. Dua yang terpo", 20)).toBe("Satu.");
    expect(wholeSentences("Tanpa titik sama seka", 21)).toBe("Tanpa titik sama seka…");
  });
  it("leaves text that is shorter than the limit or finished", () => {
    expect(wholeSentences(" Jelas dan runtut ", 300)).toBe("Jelas dan runtut");
    expect(wholeSentences("Satu. Dua.", 10)).toBe("Satu. Dua.");
    expect(wholeSentences("Tanpa batas")).toBe("Tanpa batas");
  });
});

describe("dropUnfinished", () => {
  it("drops the tail a stray double quote cut off", () => {
    expect(dropUnfinished("Strukturnya jelas. Meskipun begitu, penggunaan frasa")).toBe(
      "Strukturnya jelas.",
    );
    expect(dropUnfinished("Jelas dan runtut.")).toBe("Jelas dan runtut.");
    expect(dropUnfinished("Tanpa titik")).toBe("Tanpa titik…");
  });
});
