//! Model files on disk: status, download (resumable), import from a USB stick, delete.
//!
//! Layout: `<app data>/models/<model id>/<file name>`. A file counts as installed only
//! once its SHA-256 has been checked; a `<file name>.ok` marker records that, so the
//! multi-gigabyte hash is computed once, not on every start.

use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use futures_util::StreamExt;
use serde::Serialize;
use sha2::{Digest, Sha256};
use tauri::ipc::Channel;
use tokio::io::AsyncWriteExt;

use crate::catalog::{self, FileRole, ModelFile, ModelSpec};
use crate::error::{AppError, Result};

const PROGRESS_INTERVAL: Duration = Duration::from_millis(200);
const BUF_SIZE: usize = 1024 * 1024;
const GGUF_MAGIC: &[u8; 4] = b"GGUF";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileStatus {
    pub file_name: &'static str,
    pub role: FileRole,
    pub size: u64,
    pub installed: bool,
    /// Bytes of an unfinished download that can be resumed.
    pub partial_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelEntry {
    pub spec: &'static ModelSpec,
    pub total_size: u64,
    pub installed: bool,
    pub files: Vec<FileStatus>,
}

/// Events streamed to the UI while a download or import runs.
#[derive(Debug, Clone, Serialize)]
#[serde(
    tag = "event",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum TransferEvent {
    Progress {
        file_name: String,
        done_bytes: u64,
        total_bytes: u64,
    },
    Verifying {
        file_name: String,
    },
    FileDone {
        model_id: String,
        file_name: String,
    },
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportedFile {
    pub model_id: String,
    pub file_name: String,
}

pub struct ModelStore {
    root: PathBuf,
    /// Only one transfer at a time: they compete for the same disk and network.
    busy: AtomicBool,
    cancel: Arc<AtomicBool>,
    http: reqwest::Client,
}

/// Clears the busy flag however the transfer ends.
struct BusyGuard<'a>(&'a AtomicBool);
impl Drop for BusyGuard<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::SeqCst);
    }
}

impl ModelStore {
    pub fn new(root: PathBuf) -> Self {
        let http = reqwest::Client::builder()
            .user_agent(concat!("Qoreksian/", env!("CARGO_PKG_VERSION")))
            .connect_timeout(Duration::from_secs(30))
            .read_timeout(Duration::from_secs(60))
            .build()
            .expect("HTTP client");
        Self {
            root,
            busy: AtomicBool::new(false),
            cancel: Arc::new(AtomicBool::new(false)),
            http,
        }
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    fn file_path(&self, spec: &ModelSpec, file: &ModelFile) -> PathBuf {
        self.root.join(spec.id).join(file.file_name)
    }

    pub fn path_of(&self, spec: &ModelSpec, role: FileRole) -> Option<PathBuf> {
        spec.file(role).map(|f| self.file_path(spec, f))
    }

    fn is_installed(&self, spec: &ModelSpec, file: &ModelFile) -> bool {
        let path = self.file_path(spec, file);
        let size_ok = std::fs::metadata(&path).is_ok_and(|m| m.len() == file.size);
        let marker_ok = std::fs::read_to_string(marker_path(&path))
            .is_ok_and(|s| s.trim().eq_ignore_ascii_case(file.sha256));
        size_ok && marker_ok
    }

    pub fn entry(&self, spec: &'static ModelSpec) -> ModelEntry {
        let files: Vec<FileStatus> = spec
            .files
            .iter()
            .map(|f| {
                let installed = self.is_installed(spec, f);
                let partial_bytes = if installed {
                    0
                } else {
                    std::fs::metadata(part_path(&self.file_path(spec, f)))
                        .map(|m| m.len())
                        .unwrap_or(0)
                };
                FileStatus {
                    file_name: f.file_name,
                    role: f.role,
                    size: f.size,
                    installed,
                    partial_bytes,
                }
            })
            .collect();
        ModelEntry {
            spec,
            total_size: spec.total_size(),
            installed: files.iter().all(|f| f.installed),
            files,
        }
    }

    pub fn list(&self) -> Vec<ModelEntry> {
        catalog::CATALOG.iter().map(|s| self.entry(s)).collect()
    }

    pub fn is_model_installed(&self, spec: &ModelSpec) -> bool {
        spec.files.iter().all(|f| self.is_installed(spec, f))
    }

    pub fn cancel(&self) {
        self.cancel.store(true, Ordering::SeqCst);
    }

    fn begin(&self) -> Result<BusyGuard<'_>> {
        if self.busy.swap(true, Ordering::SeqCst) {
            return Err(AppError::Busy(
                "another download or import is running".into(),
            ));
        }
        self.cancel.store(false, Ordering::SeqCst);
        Ok(BusyGuard(&self.busy))
    }

    pub fn delete(&self, spec: &ModelSpec) -> Result<()> {
        let dir = self.root.join(spec.id);
        if dir.exists() {
            std::fs::remove_dir_all(dir)?;
        }
        Ok(())
    }

    // ---------------------------------------------------------------- download

    pub async fn download(
        &self,
        spec: &'static ModelSpec,
        events: &Channel<TransferEvent>,
    ) -> Result<()> {
        let _guard = self.begin()?;
        std::fs::create_dir_all(self.root.join(spec.id))?;

        let pending: Vec<&ModelFile> = spec
            .files
            .iter()
            .filter(|f| !self.is_installed(spec, f))
            .collect();
        let needed: u64 = pending
            .iter()
            .map(|f| {
                let have = std::fs::metadata(part_path(&self.file_path(spec, f)))
                    .map(|m| m.len())
                    .unwrap_or(0);
                f.size.saturating_sub(have)
            })
            .sum();
        check_disk_space(&self.root, needed)?;

        for file in pending {
            self.download_file(spec, file, events).await?;
        }
        Ok(())
    }

    async fn download_file(
        &self,
        spec: &ModelSpec,
        file: &ModelFile,
        events: &Channel<TransferEvent>,
    ) -> Result<()> {
        let dest = self.file_path(spec, file);
        let part = part_path(&dest);

        // Resume: hash what is already on disk, then ask the server for the rest.
        let mut have = std::fs::metadata(&part).map(|m| m.len()).unwrap_or(0);
        if have > file.size {
            std::fs::remove_file(&part)?;
            have = 0;
        }
        let mut hasher = Sha256::new();
        if have > 0 {
            let part_clone = part.clone();
            let cancel = self.cancel.clone();
            hasher = tokio::task::spawn_blocking(move || hash_prefix(&part_clone, have, &cancel))
                .await
                .map_err(|e| AppError::Engine(e.to_string()))??;
        }

        let mut req = self.http.get(file.url);
        if have > 0 {
            req = req.header(reqwest::header::RANGE, format!("bytes={have}-"));
        }
        let resp = req.send().await?.error_for_status()?;
        let resumed = resp.status() == reqwest::StatusCode::PARTIAL_CONTENT;
        if have > 0 && !resumed {
            // Server ignored the range: start over.
            have = 0;
            hasher = Sha256::new();
        }

        let mut out = tokio::fs::OpenOptions::new()
            .create(true)
            .write(true)
            .append(resumed)
            .truncate(!resumed)
            .open(&part)
            .await?;

        let mut done = have;
        let mut last = Instant::now();
        let mut stream = resp.bytes_stream();
        while let Some(chunk) = stream.next().await {
            if self.cancel.load(Ordering::SeqCst) {
                out.flush().await?;
                return Err(AppError::Cancelled);
            }
            let chunk = chunk?;
            out.write_all(&chunk).await?;
            hasher.update(&chunk);
            done += chunk.len() as u64;
            if last.elapsed() >= PROGRESS_INTERVAL {
                last = Instant::now();
                let _ = events.send(TransferEvent::Progress {
                    file_name: file.file_name.into(),
                    done_bytes: done,
                    total_bytes: file.size,
                });
            }
        }
        out.flush().await?;
        out.sync_all().await?;
        drop(out);

        let _ = events.send(TransferEvent::Progress {
            file_name: file.file_name.into(),
            done_bytes: done,
            total_bytes: file.size,
        });
        let _ = events.send(TransferEvent::Verifying {
            file_name: file.file_name.into(),
        });

        let digest = hex::encode(hasher.finalize());
        if done != file.size || !digest.eq_ignore_ascii_case(file.sha256) {
            let _ = std::fs::remove_file(&part);
            return Err(AppError::Checksum {
                file: file.file_name.into(),
            });
        }
        finalize(&part, &dest, file)?;
        let _ = events.send(TransferEvent::FileDone {
            model_id: spec.id.into(),
            file_name: file.file_name.into(),
        });
        Ok(())
    }

    // ------------------------------------------------------------------ import

    /// Import model files chosen by the teacher (files or folders, e.g. on a USB stick).
    /// Each file is matched to the catalog by size and verified by SHA-256 while copying.
    pub fn import(
        &self,
        sources: &[PathBuf],
        events: &Channel<TransferEvent>,
    ) -> Result<Vec<ImportedFile>> {
        let _guard = self.begin()?;

        let mut candidates = Vec::new();
        for src in sources {
            collect_gguf(src, 3, &mut candidates)?;
        }

        let mut matched = Vec::new();
        for path in candidates {
            let size = std::fs::metadata(&path)?.len();
            let Some((spec, file)) = catalog::find_by_size(size) else {
                continue;
            };
            check_gguf_magic(&path)?;
            matched.push((path, spec, file));
        }
        if matched.is_empty() {
            return Err(AppError::InvalidFile(
                "no Qoreksian model files found in the selection".into(),
            ));
        }

        let needed: u64 = matched
            .iter()
            .filter(|(_, spec, file)| !self.is_installed(spec, file))
            .map(|(_, _, f)| f.size)
            .sum();
        check_disk_space(&self.root, needed)?;

        let mut imported = Vec::new();
        for (src, spec, file) in matched {
            let dest = self.file_path(spec, file);
            if !self.is_installed(spec, file) && !same_file(&src, &dest) {
                std::fs::create_dir_all(self.root.join(spec.id))?;
                self.copy_verified(&src, &dest, file, events)?;
            }
            let _ = events.send(TransferEvent::FileDone {
                model_id: spec.id.into(),
                file_name: file.file_name.into(),
            });
            imported.push(ImportedFile {
                model_id: spec.id.into(),
                file_name: file.file_name.into(),
            });
        }
        Ok(imported)
    }

    fn copy_verified(
        &self,
        src: &Path,
        dest: &Path,
        file: &ModelFile,
        events: &Channel<TransferEvent>,
    ) -> Result<()> {
        let part = part_path(dest);
        let mut input = std::fs::File::open(src)?;
        let mut output = std::fs::File::create(&part)?;
        let mut hasher = Sha256::new();
        let mut buf = vec![0u8; BUF_SIZE];
        let mut done = 0u64;
        let mut last = Instant::now();
        loop {
            if self.cancel.load(Ordering::SeqCst) {
                drop(output);
                let _ = std::fs::remove_file(&part);
                return Err(AppError::Cancelled);
            }
            let n = input.read(&mut buf)?;
            if n == 0 {
                break;
            }
            output.write_all(&buf[..n])?;
            hasher.update(&buf[..n]);
            done += n as u64;
            if last.elapsed() >= PROGRESS_INTERVAL {
                last = Instant::now();
                let _ = events.send(TransferEvent::Progress {
                    file_name: file.file_name.into(),
                    done_bytes: done,
                    total_bytes: file.size,
                });
            }
        }
        output.sync_all()?;
        drop(output);
        let _ = events.send(TransferEvent::Verifying {
            file_name: file.file_name.into(),
        });
        if !hex::encode(hasher.finalize()).eq_ignore_ascii_case(file.sha256) {
            let _ = std::fs::remove_file(&part);
            return Err(AppError::Checksum {
                file: file.file_name.into(),
            });
        }
        finalize(&part, dest, file)
    }
}

/// Finds .gguf files in `path`, descending into subfolders (a copied `models` folder
/// has one subfolder per model).
fn collect_gguf(path: &Path, depth: u32, out: &mut Vec<PathBuf>) -> Result<()> {
    if path.is_dir() {
        if depth == 0 {
            return Ok(());
        }
        for entry in std::fs::read_dir(path)? {
            collect_gguf(&entry?.path(), depth - 1, out)?;
        }
    } else if path
        .extension()
        .is_some_and(|e| e.eq_ignore_ascii_case("gguf"))
    {
        out.push(path.to_path_buf());
    }
    Ok(())
}

fn part_path(dest: &Path) -> PathBuf {
    let mut p = dest.as_os_str().to_owned();
    p.push(".part");
    PathBuf::from(p)
}

fn marker_path(dest: &Path) -> PathBuf {
    let mut p = dest.as_os_str().to_owned();
    p.push(".ok");
    PathBuf::from(p)
}

fn finalize(part: &Path, dest: &Path, file: &ModelFile) -> Result<()> {
    std::fs::rename(part, dest)?;
    std::fs::write(marker_path(dest), file.sha256)?;
    Ok(())
}

fn hash_prefix(path: &Path, len: u64, cancel: &AtomicBool) -> Result<Sha256> {
    let mut hasher = Sha256::new();
    let mut f = std::fs::File::open(path)?.take(len);
    let mut buf = vec![0u8; BUF_SIZE];
    loop {
        if cancel.load(Ordering::SeqCst) {
            return Err(AppError::Cancelled);
        }
        let n = f.read(&mut buf)?;
        if n == 0 {
            return Ok(hasher);
        }
        hasher.update(&buf[..n]);
    }
}

fn check_gguf_magic(path: &Path) -> Result<()> {
    let mut magic = [0u8; 4];
    std::fs::File::open(path)?.read_exact(&mut magic)?;
    if &magic != GGUF_MAGIC {
        return Err(AppError::InvalidFile(format!(
            "{} is not a GGUF file",
            path.display()
        )));
    }
    Ok(())
}

fn same_file(a: &Path, b: &Path) -> bool {
    match (a.canonicalize(), b.canonicalize()) {
        (Ok(a), Ok(b)) => a == b,
        _ => false,
    }
}

/// Fails early with a clear message instead of halfway through a 3 GB download.
fn check_disk_space(dir: &Path, needed: u64) -> Result<()> {
    std::fs::create_dir_all(dir)?;
    let dir = dir.canonicalize()?;
    let Ok(disks) = sysinfo::Disks::new_with_refreshed_list() else {
        return Ok(());
    };
    let available = disks
        .iter()
        .filter(|d| dir.starts_with(d.mount_point()))
        .max_by_key(|d| d.mount_point().as_os_str().len())
        .map(|d| d.available_space());
    // Keep 500 MB free for the OS. If the disk can't be identified, let the write fail naturally.
    let margin = 500 * 1024 * 1024;
    match available {
        Some(available) if available < needed + margin => {
            Err(AppError::DiskSpace { needed, available })
        }
        _ => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn suffix_paths() {
        let p = Path::new("/x/model.gguf");
        assert_eq!(part_path(p), Path::new("/x/model.gguf.part"));
        assert_eq!(marker_path(p), Path::new("/x/model.gguf.ok"));
    }

    #[test]
    fn rejects_non_gguf() {
        let dir = tempfile::tempdir().unwrap();
        let bad = dir.path().join("bad.gguf");
        std::fs::write(&bad, b"NOPE....").unwrap();
        assert!(matches!(
            check_gguf_magic(&bad),
            Err(AppError::InvalidFile(_))
        ));
        let good = dir.path().join("good.gguf");
        std::fs::write(&good, b"GGUF\x03\x00\x00\x00").unwrap();
        assert!(check_gguf_magic(&good).is_ok());
    }

    #[test]
    fn prefix_hash_matches_full_hash_of_prefix() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("f");
        let data: Vec<u8> = (0..3_000_000u32).map(|i| (i % 251) as u8).collect();
        std::fs::write(&path, &data).unwrap();
        let h = hash_prefix(&path, 2_000_000, &AtomicBool::new(false)).unwrap();
        assert_eq!(
            hex::encode(h.finalize()),
            hex::encode(Sha256::digest(&data[..2_000_000]))
        );
    }

    #[test]
    fn empty_store_lists_catalog_as_not_installed() {
        let dir = tempfile::tempdir().unwrap();
        let store = ModelStore::new(dir.path().to_path_buf());
        let list = store.list();
        assert_eq!(list.len(), catalog::CATALOG.len());
        assert!(list.iter().all(|m| !m.installed));
    }

    #[test]
    fn marker_with_wrong_size_is_not_installed() {
        let dir = tempfile::tempdir().unwrap();
        let store = ModelStore::new(dir.path().to_path_buf());
        let spec = &catalog::CATALOG[0];
        let file = &spec.files[0];
        let path = store.file_path(spec, file);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(&path, b"GGUF").unwrap();
        std::fs::write(marker_path(&path), file.sha256).unwrap();
        assert!(!store.is_installed(spec, file));
    }

    #[test]
    fn finds_models_in_a_copied_models_folder() {
        let dir = tempfile::tempdir().unwrap();
        let sub = dir.path().join("models").join("qwen3.5-4b-q4km");
        std::fs::create_dir_all(&sub).unwrap();
        for name in ["a.gguf", "a.gguf.ok", "b.gguf.part", "c.GGUF"] {
            std::fs::write(sub.join(name), b"x").unwrap();
        }
        let mut found = Vec::new();
        collect_gguf(dir.path(), 3, &mut found).unwrap();
        found.sort();
        assert_eq!(found, vec![sub.join("a.gguf"), sub.join("c.GGUF")]);
    }

    #[test]
    fn only_one_transfer_at_a_time() {
        let dir = tempfile::tempdir().unwrap();
        let store = ModelStore::new(dir.path().to_path_buf());
        let guard = store.begin().unwrap();
        assert!(matches!(store.begin(), Err(AppError::Busy(_))));
        drop(guard);
        assert!(store.begin().is_ok());
    }
}
