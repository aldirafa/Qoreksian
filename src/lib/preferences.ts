/** Small settings kept on this computer (localStorage). */
import type { AcceleratorMode } from "@/lib/api";

export type FeedbackStyle = "ringkas" | "lengkap";

const KEYS = {
  accelerator: "qoreksian.accelerator",
  feedbackStyle: "qoreksian.feedbackStyle",
} as const;

function read<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return allowed.includes(v as T) ? (v as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage can be unavailable (e.g. private mode); the choice then lasts this session.
  }
}

export const preferences = {
  acceleratorMode: () => read<AcceleratorMode>(KEYS.accelerator, ["auto", "gpu", "cpu"], "auto"),
  setAcceleratorMode: (m: AcceleratorMode) => write(KEYS.accelerator, m),
  feedbackStyle: () => read<FeedbackStyle>(KEYS.feedbackStyle, ["ringkas", "lengkap"], "ringkas"),
  setFeedbackStyle: (s: FeedbackStyle) => write(KEYS.feedbackStyle, s),
};
