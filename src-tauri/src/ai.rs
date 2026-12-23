//! Optional online AI: reads handwriting and, if the teacher chooses, grades answers.
//!
//! The teacher's API keys live in the system keychain and never reach the webview: the frontend
//! builds a request without credentials, and `ai_send` adds the key for that provider and sends
//! it, only to that provider's own host.

use serde::Serialize;
use std::sync::OnceLock;
use std::time::Duration;
use tokio::sync::Notify;

/// Keychain service name; each provider's key is stored under its own user name.
const KEYCHAIN_SERVICE: &str = "id.qoreksian.app";
/// Reading a page or grading a criterion can take a while on a busy free tier.
const TIMEOUT: Duration = Duration::from_secs(180);
/// Non-secret headers the frontend may set.
const ALLOWED_HEADERS: [&str; 4] = [
    "anthropic-version",
    "anthropic-beta",
    "http-referer",
    "x-title",
];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Provider {
    Gemini,
    OpenRouter,
    Anthropic,
    /// Any OpenAI-compatible server the teacher names; the key is optional.
    Custom,
}

impl Provider {
    fn parse(id: &str) -> Result<Self, String> {
        match id {
            "gemini" => Ok(Self::Gemini),
            "openrouter" => Ok(Self::OpenRouter),
            "anthropic" => Ok(Self::Anthropic),
            "custom" => Ok(Self::Custom),
            _ => Err("unknownProvider".into()),
        }
    }

    fn id(self) -> &'static str {
        match self {
            Self::Gemini => "gemini",
            Self::OpenRouter => "openrouter",
            Self::Anthropic => "anthropic",
            Self::Custom => "custom",
        }
    }

    fn key_required(self) -> bool {
        self != Self::Custom
    }

    /// Whether a key for this provider may be sent to `url`.
    fn allows(self, url: &str) -> bool {
        let prefix = match self {
            Self::Gemini => "https://generativelanguage.googleapis.com/",
            Self::OpenRouter => "https://openrouter.ai/api/",
            Self::Anthropic => "https://api.anthropic.com/",
            Self::Custom => return custom_url_allowed(url),
        };
        url.starts_with(prefix)
    }

    /// The header that carries the key.
    fn auth_header(self, key: &str) -> (&'static str, String) {
        match self {
            Self::Gemini => ("x-goog-api-key", key.to_string()),
            Self::Anthropic => ("x-api-key", key.to_string()),
            Self::OpenRouter | Self::Custom => ("authorization", format!("Bearer {key}")),
        }
    }
}

/// A custom server must use HTTPS, except on this computer (e.g. Ollama or LM Studio).
fn custom_url_allowed(url: &str) -> bool {
    let Some(rest) = url
        .strip_prefix("https://")
        .or_else(|| url.strip_prefix("http://"))
    else {
        return false;
    };
    let host_port = rest.split(['/', '?', '#']).next().unwrap_or("");
    if host_port.is_empty() || host_port.contains('@') {
        return false;
    }
    if url.starts_with("https://") {
        return true;
    }
    let host = if let Some(v6) = host_port.strip_prefix('[') {
        v6.split(']').next().unwrap_or("")
    } else {
        host_port.split(':').next().unwrap_or("")
    };
    matches!(host, "localhost" | "127.0.0.1" | "::1")
}

fn entry(provider: Provider) -> Result<keyring::Entry, String> {
    keyring::Entry::new(KEYCHAIN_SERVICE, &format!("ai-{}", provider.id()))
        .map_err(|e| format!("keychain: {e}"))
}

fn stored_key(provider: Provider) -> Result<Option<String>, String> {
    match entry(provider)?.get_password() {
        Ok(key) => Ok(Some(key)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(format!("keychain: {e}")),
    }
}

/// Whether a key is saved for the provider.
#[tauri::command]
pub fn ai_key_status(provider: String) -> Result<bool, String> {
    Ok(stored_key(Provider::parse(&provider)?)?.is_some())
}

#[tauri::command]
pub fn ai_key_save(provider: String, key: String) -> Result<(), String> {
    let provider = Provider::parse(&provider)?;
    let key = key.trim();
    if key.is_empty() || key.len() > 512 || key.chars().any(char::is_control) {
        return Err("badKey".into());
    }
    entry(provider)?
        .set_password(key)
        .map_err(|e| format!("keychain: {e}"))
}

#[tauri::command]
pub fn ai_key_delete(provider: String) -> Result<(), String> {
    match entry(Provider::parse(&provider)?)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(format!("keychain: {e}")),
    }
}

#[derive(Debug, Serialize)]
pub struct AiReply {
    status: u16,
    body: String,
}

fn client() -> Result<&'static reqwest::Client, String> {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    if let Some(c) = CLIENT.get() {
        return Ok(c);
    }
    let c = reqwest::Client::builder()
        .timeout(TIMEOUT)
        .user_agent(concat!("Qoreksian/", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|e| format!("network: {e}"))?;
    Ok(CLIENT.get_or_init(|| c))
}

/// Wakes every request in flight so it stops (Jeda or Hentikan in the app).
fn cancel_signal() -> &'static Notify {
    static CANCEL: OnceLock<Notify> = OnceLock::new();
    CANCEL.get_or_init(Notify::new)
}

#[tauri::command]
pub fn ai_cancel() {
    cancel_signal().notify_waiters();
}

/// Posts a JSON request to the provider with its key added. The reply body is returned as is,
/// whatever its status, for the frontend to read.
#[tauri::command]
pub async fn ai_send(
    provider: String,
    url: String,
    headers: Vec<(String, String)>,
    body: String,
) -> Result<AiReply, String> {
    let provider = Provider::parse(&provider)?;
    if !provider.allows(&url) {
        return Err("badUrl".into());
    }
    // A server that needs no key (e.g. Ollama on this computer) works without a keychain.
    let key = match stored_key(provider) {
        Err(_) if !provider.key_required() => None,
        other => other?,
    };
    if provider.key_required() && key.is_none() {
        return Err("noKey".into());
    }

    let mut request = client()?
        .post(&url)
        .header("content-type", "application/json")
        .body(body);
    for (name, value) in headers {
        let name = name.to_ascii_lowercase();
        if !ALLOWED_HEADERS.contains(&name.as_str()) {
            return Err("badHeader".into());
        }
        request = request.header(name, value);
    }
    if let Some(key) = key {
        let (name, value) = provider.auth_header(&key);
        request = request.header(name, value);
    }

    let cancelled = cancel_signal().notified();
    let exchange = async {
        let response = request.send().await.map_err(|e| {
            if e.is_timeout() {
                "timeout".to_string()
            } else {
                format!("network: {e}")
            }
        })?;
        let status = response.status().as_u16();
        let body = response.text().await.map_err(|e| format!("network: {e}"))?;
        Ok(AiReply { status, body })
    };
    tokio::select! {
        reply = exchange => reply,
        () = cancelled => Err("cancelled".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keys_go_only_to_their_provider() {
        let gemini = Provider::Gemini;
        assert!(
            gemini.allows(
                "https://generativelanguage.googleapis.com/v1beta/models/x:generateContent"
            )
        );
        assert!(!gemini.allows("https://generativelanguage.googleapis.com.evil.example/"));
        assert!(!gemini.allows("http://generativelanguage.googleapis.com/"));
        assert!(Provider::Anthropic.allows("https://api.anthropic.com/v1/messages"));
        assert!(!Provider::Anthropic.allows("https://openrouter.ai/api/v1/chat/completions"));
        assert!(Provider::OpenRouter.allows("https://openrouter.ai/api/v1/chat/completions"));
    }

    #[test]
    fn custom_servers_need_https_unless_local() {
        assert!(custom_url_allowed(
            "https://api.groq.com/openai/v1/chat/completions"
        ));
        assert!(custom_url_allowed(
            "http://localhost:11434/v1/chat/completions"
        ));
        assert!(custom_url_allowed(
            "http://127.0.0.1:1234/v1/chat/completions"
        ));
        assert!(custom_url_allowed("http://[::1]:8080/v1"));
        assert!(!custom_url_allowed("http://192.168.1.5:11434/v1"));
        assert!(!custom_url_allowed("http://localhost.evil.example/v1"));
        assert!(!custom_url_allowed("https://user@host/v1"));
        assert!(!custom_url_allowed("ftp://localhost/"));
        assert!(!custom_url_allowed("https:///v1"));
    }

    #[test]
    fn providers_use_their_own_auth_header() {
        assert_eq!(Provider::Gemini.auth_header("k").0, "x-goog-api-key");
        assert_eq!(Provider::Anthropic.auth_header("k").0, "x-api-key");
        assert_eq!(
            Provider::OpenRouter.auth_header("k"),
            ("authorization", "Bearer k".to_string())
        );
        assert!(Provider::parse("other").is_err());
        assert!(!Provider::Custom.key_required());
    }
}
