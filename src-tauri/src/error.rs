use serde::Serialize;

/// Error type returned by every command. Serialized as `{ kind, message }` so the
/// frontend can pick a translated message by `kind` and still show details.
#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("{0}")]
    Io(#[from] std::io::Error),
    #[error("{0}")]
    Http(#[from] reqwest::Error),
    #[error("unknown model: {0}")]
    UnknownModel(String),
    #[error("not enough disk space: need {needed} bytes, {available} available")]
    DiskSpace { needed: u64, available: u64 },
    #[error("checksum mismatch for {file}")]
    Checksum { file: String },
    #[error("{0}")]
    InvalidFile(String),
    #[error("cancelled")]
    Cancelled,
    #[error("{0}")]
    Engine(String),
    #[error("{0}")]
    Busy(String),
    /// llama-server failed while generating an answer (reported mid-stream).
    #[error("{0}")]
    Generation(String),
    /// The GPU gave garbled answers; the answer was discarded.
    #[error("the GPU gave garbled answers")]
    GpuFaulty { switched_to_cpu: bool },
    /// A document could not be read: "unsupported:<ext>", "empty" or "corrupt".
    #[error("{0}")]
    Document(String),
}

impl AppError {
    fn kind(&self) -> &'static str {
        match self {
            AppError::Io(_) => "io",
            AppError::Http(_) => "network",
            AppError::UnknownModel(_) => "unknown_model",
            AppError::DiskSpace { .. } => "disk_space",
            AppError::Checksum { .. } => "checksum",
            AppError::InvalidFile(_) => "invalid_file",
            AppError::Cancelled => "cancelled",
            AppError::Engine(_) => "engine",
            AppError::Busy(_) => "busy",
            AppError::Generation(_) => "engine",
            AppError::GpuFaulty {
                switched_to_cpu: true,
            } => "gpu_faulty_switched",
            AppError::GpuFaulty { .. } => "gpu_faulty",
            AppError::Document(m) if m.starts_with("unsupported:") => "document_unsupported",
            AppError::Document(m) if m == "empty" => "document_empty",
            AppError::Document(_) => "document_corrupt",
        }
    }
}

impl Serialize for AppError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> std::result::Result<S::Ok, S::Error> {
        use serde::ser::SerializeStruct;
        let mut st = s.serialize_struct("AppError", 2)?;
        st.serialize_field("kind", self.kind())?;
        st.serialize_field("message", &self.to_string())?;
        st.end()
    }
}

pub type Result<T> = std::result::Result<T, AppError>;
