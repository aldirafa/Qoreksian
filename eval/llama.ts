/** Points the app's AI calls (api.chat) at a llama-server, for the benchmarks. */
import { api, type ChatRequest, type ChatResult } from "@/lib/api";

/** Same request the app's Rust side sends (src-tauri/src/llm.rs), without streaming. */
export function connectServer(url: string) {
  api.chat = async (req: ChatRequest): Promise<ChatResult> => {
    const started = Date.now();
    const body: Record<string, unknown> = {
      messages: req.messages,
      stream: false,
      temperature: req.temperature ?? 0,
      seed: req.seed ?? 42,
      max_tokens: req.maxTokens ?? 1024,
      cache_prompt: req.cachePrompt ?? true,
    };
    if (req.jsonSchema)
      body.response_format = {
        type: "json_schema",
        json_schema: { name: "result", strict: true, schema: req.jsonSchema },
      };
    const res = await fetch(`${url}/v1/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      // Bun gives up after 5 minutes by default; a big model on CPU can take longer.
      timeout: false,
    } as RequestInit);
    if (!res.ok) throw new Error(`llama-server ${res.status}: ${await res.text()}`);
    const v = (await res.json()) as {
      choices: { message: { content: string }; finish_reason: string | null }[];
      timings?: {
        prompt_n?: number;
        prompt_ms?: number;
        predicted_n?: number;
        predicted_ms?: number;
      };
    };
    const t = v.timings ?? {};
    const choice = v.choices[0];
    return {
      content: choice?.message.content ?? "",
      finishReason: choice?.finish_reason ?? null,
      timings: {
        promptTokens: t.prompt_n ?? null,
        promptMs: t.prompt_ms ?? null,
        promptPerSecond: null,
        predictedTokens: t.predicted_n ?? null,
        predictedMs: t.predicted_ms ?? null,
        predictedPerSecond: null,
      },
      wallMs: Date.now() - started,
    };
  };
}

/** Name of the model the server runs. */
export async function serverModel(url: string) {
  const models = (await (await fetch(`${url}/v1/models`)).json()) as { data?: { id: string }[] };
  return models.data?.[0]?.id ?? "?";
}
