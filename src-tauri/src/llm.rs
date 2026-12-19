//! Proxies chat requests from the UI to the local llama-server, streaming tokens back
//! over a Tauri channel. Keeps the server's port and key inside Rust.

use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Instant;

use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tauri::ipc::Channel;

use crate::engine::Connection;
use crate::error::{AppError, Result};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatRequest {
    /// OpenAI-style messages; content may include `image_url` parts with data URLs.
    pub messages: Vec<Value>,
    /// When set, the answer is constrained to this JSON schema.
    pub json_schema: Option<Value>,
    pub max_tokens: Option<u32>,
    pub temperature: Option<f32>,
    pub seed: Option<u64>,
    /// Reuse the server's cache of an identical prompt prefix (default true).
    /// The speed test turns it off so every run measures the full prompt.
    pub cache_prompt: Option<bool>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "event", rename_all = "camelCase")]
pub enum ChatEvent {
    Delta { text: String },
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Timings {
    pub prompt_tokens: Option<u64>,
    pub prompt_ms: Option<f64>,
    pub prompt_per_second: Option<f64>,
    pub predicted_tokens: Option<u64>,
    pub predicted_ms: Option<f64>,
    pub predicted_per_second: Option<f64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatResult {
    pub content: String,
    pub finish_reason: Option<String>,
    pub timings: Timings,
    pub wall_ms: u64,
}

pub fn build_body(req: &ChatRequest) -> Value {
    let mut body = json!({
        "messages": req.messages,
        "stream": true,
        // Deterministic by default: the same essay should get the same grade.
        "temperature": req.temperature.unwrap_or(0.0),
        "seed": req.seed.unwrap_or(42),
        "max_tokens": req.max_tokens.unwrap_or(1024),
        "cache_prompt": req.cache_prompt.unwrap_or(true),
    });
    if let Some(schema) = &req.json_schema {
        body["response_format"] = json!({
            "type": "json_schema",
            "json_schema": { "name": "result", "strict": true, "schema": schema },
        });
    }
    body
}

pub fn parse_timings(v: &Value) -> Timings {
    let f = |k: &str| v.get(k).and_then(Value::as_f64);
    let u = |k: &str| v.get(k).and_then(Value::as_u64);
    Timings {
        prompt_tokens: u("prompt_n"),
        prompt_ms: f("prompt_ms"),
        prompt_per_second: f("prompt_per_second"),
        predicted_tokens: u("predicted_n"),
        predicted_ms: f("predicted_ms"),
        predicted_per_second: f("predicted_per_second"),
    }
}

pub async fn chat(
    conn: Connection,
    req: ChatRequest,
    cancel: &AtomicBool,
    events: &Channel<ChatEvent>,
) -> Result<ChatResult> {
    let started = Instant::now();
    let client = reqwest::Client::builder().no_proxy().build()?;
    let resp = client
        .post(format!("{}/v1/chat/completions", conn.base_url))
        .bearer_auth(&conn.api_key)
        .json(&build_body(&req))
        .send()
        .await?;
    if !resp.status().is_success() {
        let status = resp.status();
        let text = resp.text().await.unwrap_or_default();
        return Err(AppError::Engine(format!("llama-server {status}: {text}")));
    }

    let mut content = String::new();
    let mut finish_reason = None;
    let mut timings = Timings::default();
    let mut buf = String::new();
    let mut stream = resp.bytes_stream();

    'outer: while let Some(chunk) = stream.next().await {
        if cancel.load(Ordering::SeqCst) {
            // Dropping the stream closes the connection; llama-server stops generating.
            return Err(AppError::Cancelled);
        }
        buf.push_str(&String::from_utf8_lossy(&chunk?));
        while let Some(pos) = buf.find('\n') {
            let line: String = buf.drain(..=pos).collect();
            let Some(data) = line.trim().strip_prefix("data:") else {
                continue;
            };
            let data = data.trim();
            if data == "[DONE]" {
                break 'outer;
            }
            let Ok(v) = serde_json::from_str::<Value>(data) else {
                continue;
            };
            // llama-server reports failures mid-stream as `data: {"error": {...}}`.
            if let Some(err) = v.get("error") {
                let message = err["message"]
                    .as_str()
                    .map_or_else(|| err.to_string(), String::from);
                return Err(AppError::Generation(format!("llama-server: {message}")));
            }
            if let Some(choice) = v["choices"].get(0) {
                if let Some(text) = choice["delta"]["content"].as_str()
                    && !text.is_empty()
                {
                    content.push_str(text);
                    let _ = events.send(ChatEvent::Delta { text: text.into() });
                }
                if let Some(r) = choice["finish_reason"].as_str() {
                    finish_reason = Some(r.to_string());
                }
            }
            if let Some(t) = v.get("timings") {
                timings = parse_timings(t);
            }
        }
    }

    Ok(ChatResult {
        content,
        finish_reason,
        timings,
        wall_ms: started.elapsed().as_millis() as u64,
    })
}

/// True if `text` looks like the output of a model whose computations went wrong, e.g.
/// "GGGGGGGG…": the same letter or digit many times in a row, which real answers
/// (essays, grades, transcriptions) never contain.
pub fn looks_garbled(text: &str) -> bool {
    const RUN: usize = 12;
    let mut prev = None;
    let mut run = 0;
    for c in text.chars() {
        if c.is_alphanumeric() && Some(c) == prev {
            run += 1;
            if run >= RUN {
                return true;
            }
        } else {
            run = 1;
        }
        prev = Some(c);
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn body_defaults_are_deterministic() {
        let req = ChatRequest {
            messages: vec![json!({"role": "user", "content": "hi"})],
            json_schema: None,
            max_tokens: None,
            temperature: None,
            seed: None,
            cache_prompt: None,
        };
        let b = build_body(&req);
        assert_eq!(b["temperature"], 0.0);
        assert_eq!(b["seed"], 42);
        assert_eq!(b["stream"], true);
        assert!(b.get("response_format").is_none());
    }

    #[test]
    fn body_includes_schema() {
        let req = ChatRequest {
            messages: vec![],
            json_schema: Some(json!({"type": "object"})),
            max_tokens: Some(10),
            temperature: Some(0.5),
            seed: Some(1),
            cache_prompt: Some(false),
        };
        let b = build_body(&req);
        assert_eq!(b["response_format"]["type"], "json_schema");
        assert_eq!(
            b["response_format"]["json_schema"]["schema"]["type"],
            "object"
        );
        assert_eq!(b["max_tokens"], 10);
        assert_eq!(b["cache_prompt"], false);
    }

    #[test]
    fn parses_llama_server_timings() {
        let t = parse_timings(&json!({
            "prompt_n": 120, "prompt_ms": 800.0, "prompt_per_second": 150.0,
            "predicted_n": 50, "predicted_ms": 2500.0, "predicted_per_second": 20.0
        }));
        assert_eq!(t.prompt_tokens, Some(120));
        assert_eq!(t.predicted_per_second, Some(20.0));
    }

    #[test]
    fn detects_garbled_output() {
        assert!(looks_garbled(
            "Hewan kehilangan kehilanganGGGGGGGGGGGGGGGGGGGG"
        ));
        assert!(looks_garbled(
            "{\"level\": 4, \"alasan\": \"GGGGGGGGGGGGGGGG"
        ));
        assert!(!looks_garbled("Penebangan hutan liar menyebabkan banjir."));
        assert!(!looks_garbled(
            "Jawaban: ============== bagian dua .............."
        ));
        assert!(!looks_garbled("1000000000 rupiah"));
    }
}
