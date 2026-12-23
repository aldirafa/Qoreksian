/**
 * Online AI services, as an optional stand-in for the local engine. The webview builds a
 * request without credentials; the desktop shell adds the key from the keychain and sends it
 * only to that provider's own host (src-tauri/src/ai.rs).
 */
import type { ChatMessage } from "@/lib/api";

export const AI_PROVIDERS = ["gemini", "openrouter", "anthropic", "custom"] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];

export interface ProviderInfo {
  label: string;
  /** Model used until the teacher picks another. Empty: the teacher must name one. */
  defaultModel: string;
  /** Where the teacher gets a key; null when a key is optional. */
  keyUrl: string | null;
  keyRequired: boolean;
}

export const PROVIDERS: Record<AiProvider, ProviderInfo> = {
  gemini: {
    label: "Google Gemini",
    defaultModel: "gemini-3.8-flash",
    keyUrl: "https://aistudio.google.com/apikey",
    keyRequired: true,
  },
  openrouter: {
    label: "OpenRouter",
    // Picks a free model; it must read images for handwriting.
    defaultModel: "openrouter/free",
    keyUrl: "https://openrouter.ai/settings/keys",
    keyRequired: true,
  },
  anthropic: {
    label: "Anthropic (Claude)",
    defaultModel: "claude-opus-5-6",
    keyUrl: "https://platform.claude.com/settings/keys",
    keyRequired: true,
  },
  custom: {
    label: "OpenAI-compatible",
    defaultModel: "",
    keyUrl: null,
    keyRequired: false,
  },
};

export function isProvider(value: unknown): value is AiProvider {
  return (AI_PROVIDERS as readonly unknown[]).includes(value);
}

export function modelFor(provider: AiProvider, chosen: string): string {
  return chosen.trim() || PROVIDERS[provider].defaultModel;
}

/** A request without credentials: the desktop shell adds the key and sends it. */
export interface AiRequest {
  provider: AiProvider;
  url: string;
  headers: [string, string][];
  body: string;
}

export interface RequestInput {
  provider: AiProvider;
  model: string;
  /** For the custom provider: the server's base URL, e.g. http://localhost:11434/v1. */
  baseUrl?: string;
  messages: ChatMessage[];
  jsonSchema?: object;
  maxTokens: number;
  /** Reading handwriting needs little thought; grading a bit more. */
  effort: "low" | "medium";
}

/** Claude models that accept the server-side refusal fallback. */
const CLAUDE_FALLBACK_MODELS = new Set([
  "claude-opus-5-6",
  "claude-opus-5-5",
  "claude-opus-5",
  "claude-sonnet-5-6",
  "claude-sonnet-5-5",
  "claude-fable-5-2",
  "claude-fable-5-1",
]);

/** The custom server's chat completions URL. */
export function chatCompletionsUrl(baseUrl: string): string {
  const base = baseUrl.trim().replace(/\/+$/, "");
  return base.endsWith("/chat/completions") ? base : `${base}/chat/completions`;
}

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null;

/** Keywords that structured outputs do not accept; the app clamps and trims afterwards. */
const UNSUPPORTED = new Set([
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "exclusiveMaximum",
  "multipleOf",
  "minLength",
  "maxLength",
  "maxItems",
  "pattern",
]);

/**
 * The schema in the form strict structured outputs take: no range or length limits, every
 * object closed, and only 0 or 1 as an array's minimum length.
 */
export function strictSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(strictSchema);
  if (!isObject(schema)) return schema;
  const out: Json = {};
  for (const [k, v] of Object.entries(schema)) {
    if (UNSUPPORTED.has(k)) continue;
    if (k === "minItems" && typeof v === "number" && v > 1) continue;
    out[k] =
      k === "properties" && isObject(v)
        ? Object.fromEntries(Object.entries(v).map(([name, s]) => [name, strictSchema(s)]))
        : strictSchema(v);
  }
  if (out.type === "object") out.additionalProperties = false;
  return out;
}

type Part = { kind: "text"; text: string } | { kind: "image"; mediaType: string; data: string };

function partsOf(content: ChatMessage["content"]): Part[] {
  if (typeof content === "string") return [{ kind: "text", text: content }];
  return content.map((p): Part => {
    if (p.type === "text") return { kind: "text", text: p.text };
    const m = /^data:([^;,]+);base64,(.*)$/s.exec(p.image_url.url);
    return m
      ? { kind: "image", mediaType: m[1] ?? "image/jpeg", data: m[2] ?? "" }
      : { kind: "text", text: "[image unavailable]" };
  });
}

function systemText(messages: ChatMessage[]): string {
  return messages
    .filter((m) => m.role === "system")
    .map((m) => (typeof m.content === "string" ? m.content : ""))
    .join("\n\n");
}

const turns = (messages: ChatMessage[]) => messages.filter((m) => m.role !== "system");

export function buildRequest(input: RequestInput): AiRequest {
  const { provider, messages, jsonSchema } = input;
  const model = modelFor(provider, input.model);
  const system = systemText(messages);
  switch (provider) {
    case "gemini":
      return {
        provider,
        url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        headers: [],
        body: JSON.stringify({
          ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
          contents: turns(messages).map((m) => ({
            role: m.role === "assistant" ? "model" : "user",
            parts: partsOf(m.content).map((p) =>
              p.kind === "text"
                ? { text: p.text }
                : { inline_data: { mime_type: p.mediaType, data: p.data } },
            ),
          })),
          generationConfig: {
            temperature: 0,
            ...(jsonSchema
              ? {
                  responseMimeType: "application/json",
                  responseJsonSchema: strictSchema(jsonSchema),
                }
              : {}),
          },
        }),
      };
    case "anthropic": {
      const fallback = CLAUDE_FALLBACK_MODELS.has(model);
      return {
        provider,
        url: "https://api.anthropic.com/v1/messages",
        headers: [
          ["anthropic-version", "2026-10-21"],
          ...(fallback
            ? ([["anthropic-beta", "server-side-fallback-2026-07-01"]] as [string, string][])
            : []),
        ],
        body: JSON.stringify({
          model,
          max_tokens: 16000,
          ...(system ? { system } : {}),
          output_config: {
            effort: input.effort,
            ...(jsonSchema
              ? { format: { type: "json_schema", schema: strictSchema(jsonSchema) } }
              : {}),
          },
          ...(fallback ? { fallbacks: "default" } : {}),
          messages: turns(messages).map((m) => ({
            role: m.role,
            content: partsOf(m.content).map((p) =>
              p.kind === "text"
                ? { type: "text", text: p.text }
                : {
                    type: "image",
                    source: { type: "base64", media_type: p.mediaType, data: p.data },
                  },
            ),
          })),
        }),
      };
    }
    case "openrouter":
    case "custom": {
      const body = JSON.stringify({
        model,
        messages,
        temperature: 0,
        // Room for models that think before answering, but a stop for one that loops.
        max_tokens: Math.max(4000, input.maxTokens * 2),
        ...(jsonSchema
          ? {
              response_format: {
                type: "json_schema",
                json_schema: { name: "answer", strict: true, schema: strictSchema(jsonSchema) },
              },
            }
          : {}),
      });
      return provider === "openrouter"
        ? {
            provider,
            url: "https://openrouter.ai/api/v1/chat/completions",
            headers: [
              ["HTTP-Referer", "https://github.com/aldirafa/Qoreksian"],
              ["X-Title", "Qoreksian"],
            ],
            body,
          }
        : { provider, url: chatCompletionsUrl(input.baseUrl ?? ""), headers: [], body };
    }
  }
}

/** Why a reply could not be used. */
export type AiErrorCode =
  | "desktopOnly"
  | "noKey"
  | "noConsent"
  | "badUrl"
  | "keychain"
  | "network"
  | "timeout"
  | "auth"
  | "rateLimit"
  | "model"
  | "refusal"
  | "server"
  | "badReply"
  | "cancelled";

export class AiError extends Error {
  constructor(
    readonly code: AiErrorCode,
    readonly detail = "",
  ) {
    super(detail ? `${code}: ${detail}` : code);
  }
}

/** Errors that a retry later may fix (as opposed to a setting the teacher must change). */
export function isTransient(e: AiError) {
  return ["network", "timeout", "rateLimit", "server"].includes(e.code);
}

function errorMessage(body: unknown): string {
  if (!isObject(body)) return "";
  const error = body.error;
  if (typeof error === "string") return error;
  if (isObject(error) && typeof error.message === "string") return error.message;
  return "";
}

/** The reply's text, and whether it was cut off at the token limit. */
export type ReplyText = { text: string; truncated: boolean };

/** Reads a provider's reply, or throws an AiError. */
export function replyText(provider: AiProvider, status: number, raw: string): ReplyText {
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    body = null;
  }
  if (status < 200 || status >= 300) {
    const detail = errorMessage(body) || raw.slice(0, 200);
    if (status === 401 || status === 403) throw new AiError("auth", detail);
    if (status === 429) throw new AiError("rateLimit", detail);
    if (status === 404) throw new AiError("model", detail);
    if (status === 400 && /model/i.test(detail)) throw new AiError("model", detail);
    throw new AiError("server", `${status} ${detail}`.trim());
  }
  if (!isObject(body)) throw new AiError("badReply");

  if (provider === "gemini") {
    const candidate = Array.isArray(body.candidates) ? body.candidates[0] : null;
    if (!isObject(candidate)) {
      const feedback = isObject(body.promptFeedback) ? body.promptFeedback.blockReason : null;
      throw new AiError(feedback ? "refusal" : "badReply", String(feedback ?? ""));
    }
    if (candidate.finishReason === "SAFETY" || candidate.finishReason === "PROHIBITED_CONTENT") {
      throw new AiError("refusal");
    }
    const parts =
      isObject(candidate.content) && Array.isArray(candidate.content.parts)
        ? candidate.content.parts
        : [];
    return {
      text: parts
        .filter((p): p is Json => isObject(p) && typeof p.text === "string" && p.thought !== true)
        .map((p) => p.text as string)
        .join(""),
      truncated: candidate.finishReason === "MAX_TOKENS",
    };
  }

  if (provider === "anthropic") {
    if (body.stop_reason === "refusal") throw new AiError("refusal");
    // The output never matched the schema: discard it, the app treats it as a bad answer.
    if (body.stop_reason === "schema_enforcement_failed") return { text: "", truncated: false };
    const content = Array.isArray(body.content) ? body.content : [];
    return {
      text: content
        .filter((b): b is Json => isObject(b) && b.type === "text" && typeof b.text === "string")
        .map((b) => b.text as string)
        .join(""),
      truncated: body.stop_reason === "max_tokens",
    };
  }

  // OpenAI-compatible (OpenRouter, custom). Some servers answer 200 with an error object.
  if (body.error) throw new AiError("server", errorMessage(body));
  const choice = Array.isArray(body.choices) ? body.choices[0] : null;
  const message = isObject(choice) && isObject(choice.message) ? choice.message : null;
  if (!message) throw new AiError("badReply");
  if (typeof message.refusal === "string" && message.refusal) throw new AiError("refusal");
  const truncated = isObject(choice) && choice.finish_reason === "length";
  const content = message.content;
  if (typeof content === "string") return { text: content, truncated };
  if (Array.isArray(content)) {
    return {
      text: content
        .filter((p): p is Json => isObject(p) && typeof p.text === "string")
        .map((p) => p.text as string)
        .join(""),
      truncated,
    };
  }
  throw new AiError("badReply");
}
