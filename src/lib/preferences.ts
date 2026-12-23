/** Small settings kept on this computer (localStorage). */
import type { AcceleratorMode } from "@/lib/api";

export type FeedbackStyle = "ringkas" | "lengkap";

/** How the AI's suggestion addresses the student. */
export type AddressChoice = "kamu" | "nama" | "anda" | "custom";

const KEYS = {
  accelerator: "qoreksian.accelerator",
  feedbackStyle: "qoreksian.feedbackStyle",
  address: "qoreksian.address",
  customAddress: "qoreksian.customAddress",
  essayLanguage: "qoreksian.essayLanguage",
  feedbackLanguage: "qoreksian.feedbackLanguage",
  consistency: "qoreksian.consistency",
  taskCleanup: "qoreksian.taskCleanup",
  importColumns: "qoreksian.importColumns",
  speed: "qoreksian.secondsPerCriterion",
  onboarded: "qoreksian.onboarded",
} as const;

/** Delete class tasks not opened for this many days, or never ("manual"). */
export type TaskCleanup = "manual" | "30" | "90" | "180";

/** Column headings the teacher picked last time an answer file was imported. */
export type ImportColumns = { name?: string; nis?: string; number?: string; answer?: string };

function readJson<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}

function readText(key: string, fallback: string): string {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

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
  address: () => read<AddressChoice>(KEYS.address, ["kamu", "nama", "anda", "custom"], "nama"),
  setAddress: (a: AddressChoice) => write(KEYS.address, a),
  customAddress: () => readText(KEYS.customAddress, ""),
  setCustomAddress: (s: string) => write(KEYS.customAddress, s),
  essayLanguage: () => readText(KEYS.essayLanguage, "Bahasa Indonesia"),
  setEssayLanguage: (s: string) => write(KEYS.essayLanguage, s),
  feedbackLanguage: () => readText(KEYS.feedbackLanguage, "Bahasa Indonesia"),
  setFeedbackLanguage: (s: string) => write(KEYS.feedbackLanguage, s),
  consistency: () => readText(KEYS.consistency, "0") === "1",
  setConsistency: (on: boolean) => write(KEYS.consistency, on ? "1" : "0"),
  taskCleanup: () => read<TaskCleanup>(KEYS.taskCleanup, ["manual", "30", "90", "180"], "manual"),
  setTaskCleanup: (c: TaskCleanup) => write(KEYS.taskCleanup, c),
  /** The first-run guide was finished or skipped. */
  onboarded: () => readText(KEYS.onboarded, "") === "1",
  setOnboarded: () => write(KEYS.onboarded, "1"),
  importColumns: () => readJson<ImportColumns>(KEYS.importColumns, {}),
  setImportColumns: (c: ImportColumns) => write(KEYS.importColumns, JSON.stringify(c)),
  /** Measured seconds per graded criterion, keyed by model, style and consistency. */
  speeds: () => readJson<Record<string, number>>(KEYS.speed, {}),
  setSpeeds: (s: Record<string, number>) => write(KEYS.speed, JSON.stringify(s)),
};
