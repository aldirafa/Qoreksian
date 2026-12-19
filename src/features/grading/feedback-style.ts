/**
 * How much the AI writes per rubric criterion. Most of the grading time is spent writing,
 * so a shorter answer is much faster on slow laptops.
 */
import type { FeedbackStyle } from "@/lib/preferences";

export type { FeedbackStyle };

export const FEEDBACK_STYLES: readonly FeedbackStyle[] = ["ringkas", "lengkap"];

type StyleConfig = {
  /** Added to the system prompt. */
  instruction: string;
  maxEvidence: number;
  /** Limits enforced by the JSON grammar, so the model cannot ramble past them. */
  maxReasonChars?: number;
  maxEvidenceChars?: number;
  maxSuggestionChars?: number;
  /** Upper bound on generated tokens; well above what a normal answer needs. */
  maxTokens: number;
};

const STYLES: Record<FeedbackStyle, StyleConfig> = {
  ringkas: {
    instruction:
      "Tulis singkat: alasan maksimal 2 kalimat, bukti maksimal 2 kutipan pendek, saran 1 kalimat.",
    maxEvidence: 2,
    maxReasonChars: 300,
    maxEvidenceChars: 240,
    maxSuggestionChars: 200,
    maxTokens: 350,
  },
  lengkap: {
    instruction:
      "Tulis alasan yang jelas (3-5 kalimat) yang menghubungkan bukti dengan deskripsi level, " +
      "dan saran konkret yang bisa langsung dibaca siswa.",
    maxEvidence: 4,
    // Quotes stay short even here; whole paragraphs only slow the AI down.
    maxEvidenceChars: 300,
    maxTokens: 900,
  },
};

export function styleConfig(style: FeedbackStyle): StyleConfig {
  return STYLES[style];
}

const str = (maxLength?: number) =>
  maxLength ? { type: "string", maxLength } : { type: "string" };

/** JSON schema for one criterion's grade: level, reason, quoted evidence, suggestion. */
export function gradingSchema(style: FeedbackStyle, maxLevel = 4) {
  const c = STYLES[style];
  return {
    type: "object",
    properties: {
      level: { type: "integer", minimum: 1, maximum: maxLevel },
      alasan: str(c.maxReasonChars),
      bukti: { type: "array", items: str(c.maxEvidenceChars), maxItems: c.maxEvidence },
      saran: str(c.maxSuggestionChars),
    },
    required: ["level", "alasan", "bukti", "saran"],
    additionalProperties: false,
  };
}
