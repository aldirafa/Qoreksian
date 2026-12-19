import { describe, expect, it } from "vitest";
import { findKeyword, findQuote, segments } from "./text-match";

const ANSWER =
  "Penebangan hutan  menyebabkan Banjir.\nSelain itu, “banyak hewan” kehilangan rumah.";

describe("findQuote", () => {
  it("finds quotes ignoring case, spacing and punctuation", () => {
    const spans = findQuote(ANSWER, "hutan menyebabkan banjir");
    expect(spans).not.toBeNull();
    const s = spans?.[0];
    expect(s && ANSWER.slice(s.start, s.end)).toBe("hutan  menyebabkan Banjir");
    expect(findQuote(ANSWER, '"banyak hewan" kehilangan rumah')).not.toBeNull();
  });

  it("accepts quotes shortened with an ellipsis, in order", () => {
    expect(findQuote(ANSWER, "Penebangan hutan ... kehilangan rumah")?.length).toBe(2);
    expect(findQuote(ANSWER, "kehilangan rumah ... Penebangan hutan")).toBeNull();
  });

  it("rejects paraphrases", () => {
    expect(findQuote(ANSWER, "hutan ditebang sehingga banjir")).toBeNull();
    expect(findQuote(ANSWER, "...")).toBeNull();
  });
});

describe("findKeyword", () => {
  it("matches whole words only, any case", () => {
    expect(findKeyword(ANSWER, "banjir")).toHaveLength(1);
    expect(findKeyword(ANSWER, "BANYAK HEWAN")).toHaveLength(1);
    expect(findKeyword("Daerah itu kebanjiran", "banjir")).toHaveLength(0);
    expect(findKeyword(ANSWER, "air meluap")).toHaveLength(0);
    expect(findKeyword(ANSWER, "  ")).toHaveLength(0);
  });
});

describe("segments", () => {
  it("splits text around merged marks", () => {
    const parts = segments("abcdefgh", [
      { start: 1, end: 3, kind: "keyword" },
      { start: 2, end: 5, kind: "evidence" },
      { start: 6, end: 7, kind: "keyword" },
    ]);
    expect(parts).toEqual([
      { text: "a", kind: null },
      { text: "bcde", kind: "evidence" },
      { text: "f", kind: null },
      { text: "g", kind: "keyword" },
      { text: "h", kind: null },
    ]);
  });
});
