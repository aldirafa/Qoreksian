/** Runs the AI: reading or drafting a rubric, grading an answer, or giving feedback. */
import { chat } from "@/features/ai/client";
import type { ChatResult } from "@/lib/api";
import { styleConfig } from "./feedback-style";
import {
  DRAFT_SCHEMA,
  DRAFT_SYSTEM,
  draftPrompt,
  EXTRACT_SYSTEM,
  extractPrompt,
  feedbackPrompt,
  feedbackSchema,
  feedbackSystem,
  type GradeExample,
  type GradingContext,
  gradePrompt,
  gradeSchema,
  gradeSystem,
  RUBRIC_SCHEMA,
} from "./prompts";
import {
  clampScore,
  levelsAscending,
  type Rubric,
  type RubricCriterion,
  type RubricDraft,
  rubricFromDraft,
} from "./rubric";
import { findKeyword, findQuote, type Span } from "./text-match";

/** The answer could not be used: cut off at the token limit, or not valid JSON. */
export class BadAnswerError extends Error {
  constructor(readonly result: ChatResult) {
    super(result.finishReason === "length" ? "truncated (token limit)" : "invalid JSON");
  }
}

function parse<T>(result: ChatResult): T {
  try {
    return JSON.parse(result.content) as T;
  } catch {
    throw new BadAnswerError(result);
  }
}

/** Progress while the AI writes: how many characters so far. */
export type OnText = (chars: number) => void;

async function ask<T>(
  system: string,
  user: string,
  schema: object,
  maxTokens: number,
  onText?: OnText,
  sampling?: { temperature: number; seed: number },
): Promise<T> {
  let chars = 0;
  // Report progress a few times a second, not on every token: each report re-renders
  // the page, which on a slow laptop takes CPU away from the AI itself.
  let reported = 0;
  const result = await chat(
    "grade",
    {
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      jsonSchema: schema,
      maxTokens,
      ...sampling,
    },
    (delta) => {
      chars += delta.length;
      const now = Date.now();
      if (now - reported >= 500) {
        reported = now;
        onText?.(chars);
      }
    },
  );
  return parse<T>(result);
}

// ------------------------------------------------------------------ rubric

export async function extractRubric(text: string, name: string, onText?: OnText) {
  const draft = await ask<RubricDraft>(
    EXTRACT_SYSTEM,
    extractPrompt(text),
    RUBRIC_SCHEMA,
    3000,
    onText,
  );
  return rubricFromDraft(draft, name);
}

export async function draftRubric(
  question: string,
  notes: string,
  language: string,
  name: string,
  onText?: OnText,
): Promise<Rubric> {
  const draft = await ask<RubricDraft>(
    DRAFT_SYSTEM,
    draftPrompt(question, notes, language),
    DRAFT_SCHEMA,
    1500,
    onText,
  );
  return { ...rubricFromDraft(draft, name), question };
}

// ----------------------------------------------------------------- grading

export type Evidence = { quote: string; spans: Span[] | null };

export type CriterionGrade = {
  criterionId: string;
  /** Chosen level, numbered from the lowest score (1) up; null without levels. */
  level: number | null;
  score: number;
  reason: string;
  suggestion: string;
  evidence: Evidence[];
  /** What the AI first said, to show next to the teacher's changes. */
  ai: { level: number | null; score: number };
  /** A second, independent look disagreed (consistency check). */
  secondOpinion?: { level: number | null; score: number };
};

export type KeywordHit = { keyword: string; spans: Span[] };

export type GradeOutcome = {
  criteria: (CriterionGrade | { criterionId: string; error: string })[];
  keywords: KeywordHit[];
};

type RawGrade = { bukti: string[]; alasan: string; level?: number; skor: number; saran: string };

/**
 * Checks each quote is really in the answer. A long quote may have been cut off by the
 * length limit in the middle of a word, so it may also match without its last word.
 */
export function checkEvidence(answer: string, quotes: string[]): Evidence[] {
  return quotes
    .map((q) => q.trim())
    .filter(Boolean)
    .map((quote) => {
      let spans = findQuote(answer, quote);
      const words = quote.split(/\s+/);
      if (!spans && words.length > 6) {
        const shorter = words.slice(0, -1).join(" ");
        spans = findQuote(answer, shorter);
        if (spans) return { quote: `${shorter}…`, spans };
      }
      return { quote, spans };
    });
}

/**
 * Drops an unfinished last sentence: text cut off by the grammar's length limit, or by a
 * stray double quote the model meant as a quotation mark (which ends a JSON string). Marks
 * the cut with an ellipsis when there is no whole sentence to keep.
 */
export function dropUnfinished(text: string): string {
  const t = text.trim();
  if (!t || /[.!?…"'”’)]$/.test(t)) return t;
  const last = [...t.matchAll(/[.!?…](?=\s)/g)].at(-1);
  return last?.index != null ? t.slice(0, last.index + 1) : `${t}…`;
}

/** For short phrases that need not be sentences: only trims when the limit cut them. */
export function wholeSentences(text: string, maxChars?: number): string {
  if (!maxChars || text.length < maxChars - 3) return text.trim();
  return dropUnfinished(text);
}

function toGrade(c: RubricCriterion, raw: RawGrade, answer: string): CriterionGrade {
  const levels = levelsAscending(c);
  const level =
    levels.length && raw.level != null ? Math.min(levels.length, Math.max(1, raw.level)) : null;
  const score = clampScore(c, level ? (levels[level - 1] ?? null) : null, raw.skor);
  return {
    criterionId: c.id,
    level,
    score,
    reason: dropUnfinished(raw.alasan),
    suggestion: dropUnfinished(raw.saran),
    evidence: checkEvidence(answer, raw.bukti),
    ai: { level, score },
  };
}

export type GradeProgress = { index: number; total: number; pass: 1 | 2; chars: number };

export async function gradeAnswer(opts: {
  ctx: GradingContext;
  rubric: Rubric;
  answer: string;
  keywords: string[];
  consistency: boolean;
  /** Answers the teacher graded, per criterion, for the AI to follow (calibration). */
  examples?: (criterionId: string) => GradeExample[];
  onProgress: (p: GradeProgress) => void;
  /** Called after each criterion, so results show up as they come. */
  onCriterion?: (g: GradeOutcome["criteria"][number]) => void;
  isCancelled: () => boolean;
}): Promise<GradeOutcome> {
  const { ctx, rubric, answer } = opts;
  const maxTokens = styleConfig(ctx.style).maxTokens;
  const system = gradeSystem(ctx);
  const criteria: GradeOutcome["criteria"] = [];
  const total = rubric.criteria.length;

  for (const [index, c] of rubric.criteria.entries()) {
    if (opts.isCancelled()) break;
    const prompt = gradePrompt(ctx, c, answer, opts.examples?.(c.id) ?? []);
    const run = (pass: 1 | 2) =>
      ask<RawGrade>(
        system,
        prompt,
        gradeSchema(ctx.style, c),
        maxTokens,
        (chars) => opts.onProgress({ index, total, pass, chars }),
        // The second look samples differently; at temperature 0 it would only repeat.
        pass === 2 ? { temperature: 0.7, seed: 7 } : undefined,
      );
    opts.onProgress({ index, total, pass: 1, chars: 0 });
    let item: GradeOutcome["criteria"][number];
    try {
      const grade = toGrade(c, await run(1), answer);
      if (opts.consistency && !opts.isCancelled()) {
        opts.onProgress({ index, total, pass: 2, chars: 0 });
        const second = toGrade(c, await run(2), answer);
        const differs =
          grade.level != null ? second.level !== grade.level : second.score !== grade.score;
        if (differs) grade.secondOpinion = { level: second.level, score: second.score };
      }
      item = grade;
    } catch (e) {
      // A bad answer for one criterion should not lose the others; engine errors stop.
      if (!(e instanceof BadAnswerError)) throw e;
      item = { criterionId: c.id, error: e.message };
    }
    criteria.push(item);
    opts.onCriterion?.(item);
  }

  return {
    criteria,
    keywords: opts.keywords.map((keyword) => ({ keyword, spans: findKeyword(answer, keyword) })),
  };
}

// ----------------------------------------------------------- feedback only

export type FeedbackOutcome = {
  strengths: string[];
  weaknesses: string[];
  evidence: Evidence[];
  suggestion: string;
  keywords: KeywordHit[];
};

export async function feedbackOnly(opts: {
  ctx: GradingContext;
  answer: string;
  keywords: string[];
  onText?: OnText;
}): Promise<FeedbackOutcome> {
  const { ctx, answer } = opts;
  const limits = styleConfig(ctx.style);
  const raw = await ask<{
    kekuatan: string[];
    kekurangan: string[];
    bukti: string[];
    saran: string;
  }>(
    feedbackSystem(ctx),
    feedbackPrompt(ctx, answer),
    feedbackSchema(ctx.style),
    // Three lists instead of one reason: allow a little more room.
    Math.round(styleConfig(ctx.style).maxTokens * 1.5),
    opts.onText,
  );
  return {
    strengths: raw.kekuatan.map((s) => wholeSentences(s, limits.maxReasonChars)).filter(Boolean),
    weaknesses: raw.kekurangan.map((s) => wholeSentences(s, limits.maxReasonChars)).filter(Boolean),
    evidence: checkEvidence(answer, raw.bukti),
    suggestion: dropUnfinished(raw.saran),
    keywords: opts.keywords.map((keyword) => ({ keyword, spans: findKeyword(answer, keyword) })),
  };
}
