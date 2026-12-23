import { useSyncExternalStore } from "react";
import { AI_PROVIDERS, type AiProvider, isProvider } from "./providers";

const STORAGE_KEY = "qoreksian.onlineAi";

/**
 * What the online AI is used for. `local`: nothing leaves the laptop. `read`: photos of
 * handwriting go online to be read; grading stays local. `all`: reading and grading online.
 */
export const AI_MODES = ["local", "read", "all"] as const;
export type AiMode = (typeof AI_MODES)[number];

/** What the teacher agreed to send to a service, and when (ISO date). */
export type Consent = { at: string; scope: "read" | "all" };

/** Chosen mode, provider and models. Keys are not here: they live in the system keychain. */
export interface AiSettings {
  mode: AiMode;
  provider: AiProvider;
  /** Model per provider; empty means the provider's default. */
  models: Record<AiProvider, string>;
  /** Base URL of the custom OpenAI-compatible server. */
  customBaseUrl: string;
  /** What the teacher agreed to send to each provider, or absent. */
  consent: Partial<Record<AiProvider, Consent>>;
}

export function defaultAiSettings(): AiSettings {
  return {
    mode: "local",
    provider: "gemini",
    models: { gemini: "", openrouter: "", anthropic: "", custom: "" },
    customBaseUrl: "",
    consent: {},
  };
}

export function parseAiSettings(text: string | null): AiSettings {
  const settings = defaultAiSettings();
  try {
    const raw = JSON.parse(text ?? "null");
    if (typeof raw !== "object" || raw === null) return settings;
    if ((AI_MODES as readonly unknown[]).includes(raw.mode)) settings.mode = raw.mode;
    if (isProvider(raw.provider)) settings.provider = raw.provider;
    for (const p of AI_PROVIDERS) {
      const model = raw.models?.[p];
      if (typeof model === "string") settings.models[p] = model;
      const consent = raw.consent?.[p];
      if (typeof consent?.at === "string" && (consent.scope === "read" || consent.scope === "all"))
        settings.consent[p] = { at: consent.at, scope: consent.scope };
    }
    if (typeof raw.customBaseUrl === "string") settings.customBaseUrl = raw.customBaseUrl;
  } catch {
    // Unreadable settings: start again from the defaults.
  }
  return settings;
}

function load(): AiSettings {
  try {
    return parseAiSettings(localStorage.getItem(STORAGE_KEY));
  } catch {
    return defaultAiSettings();
  }
}

let current: AiSettings | null = null;
const listeners = new Set<() => void>();

export function getAiSettings(): AiSettings {
  current ??= load();
  return current;
}

export function setAiSettings(next: AiSettings) {
  current = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage can be unavailable; the choice then lasts this session.
  }
  for (const l of listeners) l();
}

export function useAiSettings(): AiSettings {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    getAiSettings,
    getAiSettings,
  );
}

/** What the AI is doing: reading handwriting, or everything else (grading, rubrics). */
export type AiUse = "read" | "grade";

/** Whether the teacher agreed to send what the chosen mode sends to the chosen service. */
export function consented(settings: AiSettings): boolean {
  const c = settings.consent[settings.provider];
  if (!c || settings.mode === "local") return false;
  return c.scope === "all" || settings.mode === "read";
}

/** Whether this use goes online with the current settings. */
export function usesOnline(settings: AiSettings, use: AiUse): boolean {
  if (!consented(settings)) return false;
  return settings.mode === "all" || use === "read";
}
