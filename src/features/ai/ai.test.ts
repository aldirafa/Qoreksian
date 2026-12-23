import { describe, expect, it } from "vitest";
import type { ChatMessage } from "@/lib/api";
import { AiError, buildRequest, chatCompletionsUrl, replyText, strictSchema } from "./providers";
import { consented, defaultAiSettings, parseAiSettings, usesOnline } from "./settings";

const schema = {
  type: "object",
  properties: {
    level: { type: "integer", minimum: 1, maximum: 4 },
    alasan: { type: "string", maxLength: 300 },
    bukti: { type: "array", items: { type: "string", maxLength: 80 }, maxItems: 2, minItems: 2 },
    nested: { type: "object", properties: { a: { type: "string", minLength: 1 } } },
  },
  required: ["level", "alasan", "bukti", "nested"],
  additionalProperties: false,
};

const messages: ChatMessage[] = [
  { role: "system", content: "Anda guru." },
  {
    role: "user",
    content: [
      { type: "text", text: "Baca foto ini." },
      { type: "image_url", image_url: { url: "data:image/jpeg;base64,QUJD" } },
    ],
  },
];

describe("strictSchema", () => {
  it("drops limits that structured outputs refuse and closes every object", () => {
    expect(strictSchema(schema)).toEqual({
      type: "object",
      properties: {
        level: { type: "integer" },
        alasan: { type: "string" },
        bukti: { type: "array", items: { type: "string" } },
        nested: {
          type: "object",
          properties: { a: { type: "string" } },
          additionalProperties: false,
        },
      },
      required: ["level", "alasan", "bukti", "nested"],
      additionalProperties: false,
    });
  });

  it("keeps a property that happens to be named like a keyword", () => {
    const s = strictSchema({ type: "object", properties: { maximum: { type: "integer" } } });
    expect(s).toMatchObject({ properties: { maximum: { type: "integer" } } });
  });
});

describe("buildRequest", () => {
  const base = { model: "", messages, jsonSchema: schema, maxTokens: 500, effort: "low" as const };

  it("sends Claude a system prompt, an image block, effort and a JSON schema", () => {
    const r = buildRequest({ ...base, provider: "anthropic" });
    expect(r.url).toBe("https://api.anthropic.com/v1/messages");
    expect(r.headers).toContainEqual(["anthropic-version", "2026-10-21"]);
    expect(r.headers).toContainEqual(["anthropic-beta", "server-side-fallback-2026-07-01"]);
    const body = JSON.parse(r.body);
    expect(body.model).toBe("claude-opus-5-6");
    expect(body.system).toBe("Anda guru.");
    expect(body.fallbacks).toBe("default");
    expect(body.temperature).toBeUndefined();
    expect(body.output_config.effort).toBe("low");
    expect(body.output_config.format.type).toBe("json_schema");
    expect(body.output_config.format.schema.properties.level).toEqual({ type: "integer" });
    expect(body.messages).toEqual([
      {
        role: "user",
        content: [
          { type: "text", text: "Baca foto ini." },
          { type: "image", source: { type: "base64", media_type: "image/jpeg", data: "QUJD" } },
        ],
      },
    ]);
  });

  it("sends Gemini a system instruction, inline image data and a JSON response schema", () => {
    const r = buildRequest({ ...base, provider: "gemini", model: "gemini-x" });
    expect(r.url).toContain("/models/gemini-x:generateContent");
    const body = JSON.parse(r.body);
    expect(body.systemInstruction.parts[0].text).toBe("Anda guru.");
    expect(body.contents[0].parts[1]).toEqual({
      inline_data: { mime_type: "image/jpeg", data: "QUJD" },
    });
    expect(body.generationConfig.responseMimeType).toBe("application/json");
  });

  it("passes OpenAI-style messages through with a strict response format", () => {
    const r = buildRequest({
      ...base,
      provider: "custom",
      model: "llava",
      baseUrl: "http://localhost:11434/v1/",
    });
    expect(r.url).toBe("http://localhost:11434/v1/chat/completions");
    const body = JSON.parse(r.body);
    expect(body.messages).toEqual(messages);
    expect(body.response_format.json_schema.strict).toBe(true);
  });

  it("finds the chat completions URL", () => {
    expect(chatCompletionsUrl("https://api.groq.com/openai/v1")).toBe(
      "https://api.groq.com/openai/v1/chat/completions",
    );
  });
});

describe("replyText", () => {
  it("reads each provider's text and notices a cut-off answer", () => {
    expect(
      replyText(
        "anthropic",
        200,
        JSON.stringify({ stop_reason: "max_tokens", content: [{ type: "text", text: "{" }] }),
      ),
    ).toEqual({ text: "{", truncated: true });
    expect(
      replyText(
        "gemini",
        200,
        JSON.stringify({
          candidates: [
            {
              finishReason: "STOP",
              content: { parts: [{ text: "x", thought: true }, { text: "y" }] },
            },
          ],
        }),
      ),
    ).toEqual({ text: "y", truncated: false });
    expect(
      replyText(
        "openrouter",
        200,
        JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: "ok" } }] }),
      ),
    ).toEqual({ text: "ok", truncated: false });
  });

  it("treats an answer that never matched the schema as empty, so it counts as a bad answer", () => {
    const raw = JSON.stringify({ stop_reason: "schema_enforcement_failed", content: [] });
    expect(replyText("anthropic", 200, raw).text).toBe("");
  });

  it("turns failures into error codes the app can explain", () => {
    const code = (status: number, body: unknown) => {
      try {
        replyText("anthropic", status, JSON.stringify(body));
      } catch (e) {
        return e instanceof AiError ? e.code : "other";
      }
      return "none";
    };
    expect(code(401, { error: { message: "bad key" } })).toBe("auth");
    expect(code(429, {})).toBe("rateLimit");
    expect(code(404, {})).toBe("model");
    expect(code(500, {})).toBe("server");
    expect(code(200, { stop_reason: "refusal", content: [] })).toBe("refusal");
  });
});

describe("settings", () => {
  it("stays local until the teacher agrees, and agreement to read does not cover grading", () => {
    const s = { ...defaultAiSettings(), mode: "all" as const };
    expect(usesOnline(s, "read")).toBe(false);
    const readOnly = { ...s, consent: { gemini: { at: "2026-12-23", scope: "read" as const } } };
    expect(consented(readOnly)).toBe(false);
    expect(usesOnline({ ...readOnly, mode: "read" }, "read")).toBe(true);
    expect(usesOnline({ ...readOnly, mode: "read" }, "grade")).toBe(false);
    const all = { ...s, consent: { gemini: { at: "2026-12-23", scope: "all" as const } } };
    expect(usesOnline(all, "grade")).toBe(true);
    expect(usesOnline({ ...all, mode: "local" }, "read")).toBe(false);
  });

  it("reads saved settings and ignores what it does not know", () => {
    const s = parseAiSettings(
      JSON.stringify({
        mode: "read",
        provider: "anthropic",
        models: { anthropic: "claude-sonnet-5-6", other: "x" },
        consent: { anthropic: { at: "2026-12-23", scope: "read" }, gemini: "yes" },
      }),
    );
    expect(s.mode).toBe("read");
    expect(s.provider).toBe("anthropic");
    expect(s.models.anthropic).toBe("claude-sonnet-5-6");
    expect(s.consent).toEqual({ anthropic: { at: "2026-12-23", scope: "read" } });
    expect(parseAiSettings("not json")).toEqual(defaultAiSettings());
  });
});
