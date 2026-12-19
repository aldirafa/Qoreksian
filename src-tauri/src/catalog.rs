//! The models teachers can choose from. Pinned to exact Hugging Face revisions and
//! SHA-256 checksums, so a download or a file imported from a USB stick is verified
//! byte for byte.

use serde::Serialize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Tier {
    Ringan,
    Standar,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum FileRole {
    /// Language model weights.
    Model,
    /// Vision projector, used to read photos of handwriting.
    Mmproj,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelFile {
    pub role: FileRole,
    pub file_name: &'static str,
    pub url: &'static str,
    pub size: u64,
    pub sha256: &'static str,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelSpec {
    pub id: &'static str,
    pub tier: Tier,
    pub display_name: &'static str,
    pub license: &'static str,
    pub source_url: &'static str,
    /// Minimum total system RAM we expect it to run on, in bytes.
    pub min_memory: u64,
    pub context_size: u32,
    pub files: &'static [ModelFile],
}

impl ModelSpec {
    pub fn total_size(&self) -> u64 {
        self.files.iter().map(|f| f.size).sum()
    }

    pub fn file(&self, role: FileRole) -> Option<&ModelFile> {
        self.files.iter().find(|f| f.role == role)
    }
}

const GIB: u64 = 1024 * 1024 * 1024;

pub static CATALOG: &[ModelSpec] = &[
    ModelSpec {
        id: "qwen3.5-4b-q4km",
        tier: Tier::Ringan,
        display_name: "Qwen3.5 4B",
        license: "Apache-2.0",
        source_url: "https://huggingface.co/ggml-org/Qwen3.5-4B-GGUF",
        min_memory: 8 * GIB,
        context_size: 8192,
        files: &[
            ModelFile {
                role: FileRole::Model,
                file_name: "Qwen3.5-4B-Q4_K_M.gguf",
                url: "https://huggingface.co/ggml-org/Qwen3.5-4B-GGUF/resolve/8d43d974efc48399cb58957ad49c8b26bf5a109c/Qwen3.5-4B-Q4_K_M.gguf",
                size: 3_032_091_584,
                sha256: "217002fa8008ef4fc6d548353a3aebef055a96e6ff8e0e2c0953ef8254a89c14",
            },
            ModelFile {
                role: FileRole::Mmproj,
                file_name: "mmproj-Qwen3.5-4B-Q8_0.gguf",
                url: "https://huggingface.co/ggml-org/Qwen3.5-4B-GGUF/resolve/8d43d974efc48399cb58957ad49c8b26bf5a109c/mmproj-Qwen3.5-4B-Q8_0.gguf",
                size: 366_894_560,
                sha256: "5a5ba634d46f9888599963bfc52194eadf099e1efdbee46d71957d911cf62654",
            },
        ],
    },
    ModelSpec {
        id: "gemma-4-12b-q4_0",
        tier: Tier::Standar,
        display_name: "Gemma 4 12B",
        license: "Apache-2.0",
        source_url: "https://huggingface.co/ggml-org/gemma-4-12B-it-GGUF",
        min_memory: 16 * GIB,
        context_size: 8192,
        files: &[
            ModelFile {
                role: FileRole::Model,
                file_name: "gemma-4-12B-it-Q4_0.gguf",
                url: "https://huggingface.co/ggml-org/gemma-4-12B-it-GGUF/resolve/501d13dba70e3c02b1b12c78fd9e6b08ad413960/gemma-4-12B-it-Q4_0.gguf",
                size: 7_219_673_216,
                sha256: "3712b9bd32cae83a22f67ee7a4466d8d7a4f21646ac8a07d19bf9418e8767a70",
            },
            ModelFile {
                role: FileRole::Mmproj,
                file_name: "mmproj-gemma-4-12B-it-Q8_0.gguf",
                url: "https://huggingface.co/ggml-org/gemma-4-12B-it-GGUF/resolve/501d13dba70e3c02b1b12c78fd9e6b08ad413960/mmproj-gemma-4-12B-it-Q8_0.gguf",
                size: 158_987_648,
                sha256: "6b1088334bda27d7f293dcf426c0efaf1f1f20b65415ea354b695dbed9a0d65d",
            },
        ],
    },
];

pub fn find(id: &str) -> Option<&'static ModelSpec> {
    CATALOG.iter().find(|m| m.id == id)
}

/// Locate a catalog file by its exact size (cheap pre-check before hashing an import).
pub fn find_by_size(size: u64) -> Option<(&'static ModelSpec, &'static ModelFile)> {
    CATALOG
        .iter()
        .flat_map(|m| m.files.iter().map(move |f| (m, f)))
        .find(|(_, f)| f.size == size)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn one_model_per_tier_each_with_model_and_mmproj() {
        for tier in [Tier::Ringan, Tier::Standar] {
            let specs: Vec<_> = CATALOG.iter().filter(|m| m.tier == tier).collect();
            assert_eq!(specs.len(), 1, "{tier:?}");
            assert!(specs[0].file(FileRole::Model).is_some());
            assert!(specs[0].file(FileRole::Mmproj).is_some());
        }
    }

    #[test]
    fn entries_are_well_formed() {
        for m in CATALOG {
            for f in m.files {
                assert_eq!(f.sha256.len(), 64, "{}", f.file_name);
                assert!(f.sha256.chars().all(|c| c.is_ascii_hexdigit()));
                assert!(f.url.ends_with(f.file_name));
                assert!(f.url.starts_with("https://huggingface.co/"));
            }
        }
    }

    #[test]
    fn file_sizes_are_unique_so_imports_can_be_matched() {
        let mut sizes: Vec<u64> = CATALOG
            .iter()
            .flat_map(|m| m.files.iter().map(|f| f.size))
            .collect();
        let n = sizes.len();
        sizes.sort();
        sizes.dedup();
        assert_eq!(sizes.len(), n);
    }

    #[test]
    fn ringan_fits_the_8gb_budget() {
        let ringan = CATALOG.iter().find(|m| m.tier == Tier::Ringan).unwrap();
        assert!(ringan.total_size() < 3_600_000_000);
    }
}
