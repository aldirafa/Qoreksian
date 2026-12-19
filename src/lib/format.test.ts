import { describe, expect, it } from "vitest";
import { formatBytes, formatSeconds, percent } from "./format";

describe("format", () => {
  it("formats bytes with the locale's decimal separator", () => {
    expect(formatBytes(3_398_986_144, "id")).toBe("3,2 GB");
    expect(formatBytes(3_398_986_144, "en")).toBe("3.2 GB");
    expect(formatBytes(366_894_560, "en")).toBe("350 MB");
  });

  it("formats seconds", () => {
    expect(formatSeconds(20_094, "en")).toBe("20.1 s");
  });

  it("clamps percentages", () => {
    expect(percent(5, 10)).toBe(50);
    expect(percent(11, 10)).toBe(100);
    expect(percent(1, 0)).toBe(0);
  });
});
