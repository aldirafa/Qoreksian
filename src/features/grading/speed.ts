/**
 * How long grading one rubric criterion takes on this laptop, measured as the teacher
 * grades, so a class can be given a time estimate before it starts.
 */
import { type FeedbackStyle, preferences } from "@/lib/preferences";

/** Before anything is measured: about what the test laptops took (see docs/PLAN.md). */
const DEFAULT_SECONDS: Record<FeedbackStyle, number> = { ringkas: 35, lengkap: 70 };

export function speedKey(modelId: string | null, style: FeedbackStyle, consistency: boolean) {
  return `${modelId ?? "?"}|${style}|${consistency ? 2 : 1}`;
}

/**
 * Adds one measurement; recent ones count more, as the laptop warms up or cools down,
 * but not so much that one slow criterion swings the estimate.
 */
export function recordCriterionTime(key: string, ms: number) {
  if (!(ms > 0)) return;
  const speeds = preferences.speeds();
  const seconds = ms / 1000;
  const old = speeds[key];
  speeds[key] = old ? old * 0.8 + seconds * 0.2 : seconds;
  preferences.setSpeeds(speeds);
}

/** Reading one handwritten page, before it is measured: Ringan on a 4-core CPU. */
const DEFAULT_PAGE_SECONDS = 75;

const pageKey = (modelId: string | null) => `read|${modelId ?? "?"}`;

export function recordPageTime(modelId: string | null, ms: number) {
  recordCriterionTime(pageKey(modelId), ms);
}

export function secondsPerPage(modelId: string | null): { seconds: number; measured: boolean } {
  const measured = preferences.speeds()[pageKey(modelId)];
  return measured
    ? { seconds: measured, measured: true }
    : { seconds: DEFAULT_PAGE_SECONDS, measured: false };
}

export function secondsPerCriterion(
  modelId: string | null,
  style: FeedbackStyle,
  consistency: boolean,
): { seconds: number; measured: boolean } {
  const measured = preferences.speeds()[speedKey(modelId, style, consistency)];
  if (measured) return { seconds: measured, measured: true };
  return { seconds: DEFAULT_SECONDS[style] * (consistency ? 2 : 1), measured: false };
}
