import { describe, expect, it } from "vitest";
import { gradingSchema } from "@/features/grading/feedback-style";
import type { ChatResult } from "@/lib/api";
import { type BenchmarkResult, checkGrading, formatReport, parseGrading } from "./benchmark";

const result = (content: string, wallMs = 20_000): ChatResult => ({
  content,
  finishReason: "stop",
  wallMs,
  timings: {
    promptTokens: 600,
    promptMs: 4000,
    promptPerSecond: 150,
    predictedTokens: 180,
    predictedMs: 16000,
    predictedPerSecond: 11.25,
  },
});

describe("benchmark", () => {
  it("parses grading JSON and rejects malformed output", () => {
    expect(parseGrading('{"level":3,"alasan":"a","bukti":["x"],"saran":"s"}')?.level).toBe(3);
    expect(parseGrading('{"level":"3"}')).toBeUndefined();
    expect(parseGrading("not json")).toBeUndefined();
  });

  it("explains unusable answers", () => {
    expect(checkGrading({ ...result('{"level":'), finishReason: "length" }).error).toBe(
      "truncated (token limit)",
    );
    expect(checkGrading(result("GGGG")).error).toBe("invalid JSON");
    expect(checkGrading(result('{"level":2,"bukti":[]}')).parsed?.level).toBe(2);
  });

  it("limits the short feedback style in the schema", () => {
    const short = gradingSchema("ringkas");
    const full = gradingSchema("lengkap");
    expect(short.properties.bukti.maxItems).toBe(2);
    expect(short.properties.alasan).toHaveProperty("maxLength");
    expect(full.properties.bukti.maxItems).toBe(4);
    expect(full.properties.alasan).not.toHaveProperty("maxLength");
  });

  it("formats a copyable report", () => {
    const grading = '{"level":4,"alasan":"a","bukti":["x"],"saran":"s"}';
    const r: BenchmarkResult = {
      style: "ringkas",
      grading: [
        { result: result(grading), parsed: parseGrading(grading) },
        { result: result(grading), parsed: parseGrading(grading) },
      ],
      vision: { result: result("Penebangan hutan liar", 7000) },
      consistent: true,
    };
    const report = formatReport({
      appVersion: "0.1.0",
      hardware: {
        os: "Windows",
        osVersion: "11",
        arch: "x86_64",
        cpu: "Intel i5",
        cpuCores: 8,
        totalMemory: 8 * 1024 ** 3,
        availableMemory: 4 * 1024 ** 3,
        recommendedTier: "ringan",
      },
      engine: {
        state: "ready",
        modelId: "qwen3.5-4b-q4km",
        loadMs: 12_000,
        memoryBytes: 3 * 1024 ** 3,
        accelerator: { backend: "Vulkan", device: "Intel Iris Xe", memoryMib: 4000 },
        mode: "auto",
        onGpu: false,
        gpuCheck: "fellBack",
        error: null,
      },
      modelName: "Qwen3.5 4B (ringan)",
      result: r,
    });
    expect(report).toContain("ram: 8.0 GB");
    expect(report).toContain("gpu: Vulkan - Intel Iris Xe (4000 MiB)");
    expect(report).toContain("running on: CPU (mode auto, gpu check fellBack)");
    expect(report).toContain("feedback: ringkas");
    expect(report).toContain("grading #2: 20.0 s");
    expect(report).toContain("gen 180 tok @ 11.3 tok/s | level 4");
    expect(report).toContain("consistent: yes");
    expect(report).toContain("vision text: Penebangan hutan liar");
  });
});
