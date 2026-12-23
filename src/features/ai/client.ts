/**
 * One way in for every AI call: the local engine, or the online service the teacher chose
 * for this use (see settings.ts).
 */
import { invoke } from "@tauri-apps/api/core";
import { api, type ChatRequest, type ChatResult } from "@/lib/api";
import { inDesktop } from "@/lib/tauri";
import {
  AiError,
  type AiProvider,
  buildRequest,
  modelFor,
  PROVIDERS,
  replyText,
} from "./providers";
import { type AiSettings, type AiUse, consented, getAiSettings, usesOnline } from "./settings";

/** Turns an error string from the desktop shell into an AiError. */
function shellError(error: unknown): AiError {
  const text = String(error);
  const [code, ...rest] = text.split(": ");
  const detail = rest.join(": ");
  switch (code) {
    case "noKey":
    case "badUrl":
    case "timeout":
    case "keychain":
    case "network":
    case "cancelled":
      return new AiError(code, detail);
    default:
      return new AiError("server", text);
  }
}

async function call<T>(command: string, args: Record<string, unknown>): Promise<T> {
  if (!inDesktop()) throw new AiError("desktopOnly");
  try {
    return await invoke<T>(command, args);
  } catch (error) {
    throw shellError(error);
  }
}

export const hasAiKey = (provider: AiProvider) => call<boolean>("ai_key_status", { provider });
export const saveAiKey = (provider: AiProvider, key: string) =>
  call<void>("ai_key_save", { provider, key });
export const deleteAiKey = (provider: AiProvider) => call<void>("ai_key_delete", { provider });

/** For "graded by" notes and speed estimates: online runs are told apart from local ones. */
export function onlineModelId(settings: AiSettings): string {
  return `online:${settings.provider}:${modelFor(settings.provider, settings.models[settings.provider])}`;
}

/** "Google Gemini (gemini-3.8-flash)" for a model id from onlineModelId, else null. */
export function onlineModelLabel(modelId: string | null | undefined): string | null {
  const m = /^online:([^:]+):(.*)$/.exec(modelId ?? "");
  if (!m) return null;
  const info = PROVIDERS[m[1] as AiProvider];
  const model = m[2] ?? "";
  return info ? `${info.label} (${model})` : model;
}

/**
 * While set, every call stays on the local engine: the queue sets it when the teacher chose to
 * carry on locally after the online service failed.
 */
let localOnly = false;
export function setLocalOnly(on: boolean) {
  localOnly = on;
}

export function goesOnline(use: AiUse): boolean {
  return !localOnly && usesOnline(getAiSettings(), use);
}

/** The model that a call for this use runs on, given the local engine's model. */
export function modelIdFor(use: AiUse, localModelId: string | null): string | null {
  return goesOnline(use) ? onlineModelId(getAiSettings()) : localModelId;
}

async function onlineChat(use: AiUse, request: ChatRequest): Promise<ChatResult> {
  const settings = getAiSettings();
  const { provider } = settings;
  if (!consented(settings)) throw new AiError("noConsent");
  const started = Date.now();
  const built = buildRequest({
    provider,
    model: settings.models[provider],
    baseUrl: settings.customBaseUrl,
    messages: request.messages,
    jsonSchema: request.jsonSchema,
    maxTokens: request.maxTokens ?? 2000,
    effort: use === "read" ? "low" : "medium",
  });
  const reply = await call<{ status: number; body: string }>("ai_send", {
    provider,
    url: built.url,
    headers: built.headers,
    body: built.body,
  });
  const { text, truncated } = replyText(provider, reply.status, reply.body);
  return {
    content: text,
    finishReason: truncated ? "length" : "stop",
    timings: {
      promptTokens: null,
      promptMs: null,
      promptPerSecond: null,
      predictedTokens: null,
      predictedMs: null,
      predictedPerSecond: null,
    },
    wallMs: Date.now() - started,
  };
}

/** Runs one AI call for this use, locally or online. */
export async function chat(
  use: AiUse,
  request: ChatRequest,
  onDelta?: (text: string) => void,
): Promise<ChatResult> {
  if (!goesOnline(use)) return api.chat(request, onDelta);
  const result = await onlineChat(use, request);
  // No streaming online: report the whole answer at once, for progress displays.
  onDelta?.(result.content);
  return result;
}

/** Stops the AI call in flight, local or online. */
export async function cancelAi() {
  await Promise.allSettled([api.chatCancel(), inDesktop() ? invoke("ai_cancel") : null]);
}
