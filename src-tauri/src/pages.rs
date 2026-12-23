//! Photos and scanned pages of students' handwritten answers. The frontend shrinks each
//! page to a JPEG first; here they are kept as one file each in a folder per task, so the
//! task file itself stays small.

use std::path::{Path, PathBuf};

use crate::error::{AppError, Result};

/// Largest file the teacher can pick as a page or an answer file (a scanned PDF of a
/// whole class can be big).
pub const MAX_PICKED_BYTES: u64 = 200 * 1024 * 1024;

/// File types read for answers: photos and PDFs.
const PICKED_EXTENSIONS: &[&str] = &["jpg", "jpeg", "png", "webp", "bmp", "gif", "pdf"];

pub struct PageStore {
    dir: PathBuf,
}

fn check_id(id: &str) -> Result<()> {
    let ok = !id.is_empty()
        && id.len() <= 64
        && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
    if ok {
        Ok(())
    } else {
        Err(AppError::InvalidFile(format!("bad id: {id}")))
    }
}

impl PageStore {
    pub fn new(dir: PathBuf) -> Self {
        Self { dir }
    }

    fn task_dir(&self, task_id: &str) -> Result<PathBuf> {
        check_id(task_id)?;
        Ok(self.dir.join(task_id))
    }

    fn path(&self, task_id: &str, page_id: &str) -> Result<PathBuf> {
        check_id(page_id)?;
        Ok(self.task_dir(task_id)?.join(format!("{page_id}.jpg")))
    }

    pub fn save(&self, task_id: &str, page_id: &str, bytes: &[u8]) -> Result<()> {
        if !bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
            return Err(AppError::InvalidFile("not a JPEG".into()));
        }
        let path = self.path(task_id, page_id)?;
        std::fs::create_dir_all(path.parent().expect("has a parent"))?;
        let tmp = path.with_extension("jpg.tmp");
        std::fs::write(&tmp, bytes)?;
        std::fs::rename(&tmp, &path)?;
        Ok(())
    }

    pub fn load(&self, task_id: &str, page_id: &str) -> Result<Vec<u8>> {
        Ok(std::fs::read(self.path(task_id, page_id)?)?)
    }

    /// Removes the pages of a task that no student uses any more.
    pub fn prune(&self, task_id: &str, keep: &[String]) -> Result<usize> {
        let Ok(entries) = std::fs::read_dir(self.task_dir(task_id)?) else {
            return Ok(0);
        };
        let mut removed = 0;
        for entry in entries.flatten() {
            let path = entry.path();
            let stem = path
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or_default();
            if !keep.iter().any(|k| k == stem) && std::fs::remove_file(&path).is_ok() {
                removed += 1;
            }
        }
        Ok(removed)
    }

    pub fn delete_task(&self, task_id: &str) -> Result<()> {
        match std::fs::remove_dir_all(self.task_dir(task_id)?) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.into()),
            _ => Ok(()),
        }
    }
}

/// Bytes of a photo or PDF the teacher picked, for the frontend to turn into pages.
pub fn read_picked(path: &Path) -> Result<Vec<u8>> {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_ascii_lowercase)
        .unwrap_or_default();
    if !PICKED_EXTENSIONS.contains(&ext.as_str()) {
        return Err(AppError::Document(format!("unsupported:{ext}")));
    }
    if std::fs::metadata(path)?.len() > MAX_PICKED_BYTES {
        return Err(AppError::InvalidFile("too large".into()));
    }
    Ok(std::fs::read(path)?)
}

#[cfg(test)]
mod tests {
    use super::*;

    const JPEG: &[u8] = &[0xFF, 0xD8, 0xFF, 0xE0, 1, 2, 3];

    #[test]
    fn saves_loads_prunes_and_deletes() {
        let dir = tempfile::tempdir().unwrap();
        let store = PageStore::new(dir.path().join("pages"));
        store.save("t1", "p1", JPEG).unwrap();
        store.save("t1", "p2", JPEG).unwrap();
        assert_eq!(store.load("t1", "p1").unwrap(), JPEG);
        assert_eq!(store.prune("t1", &["p2".into()]).unwrap(), 1);
        assert!(store.load("t1", "p1").is_err());
        assert!(store.load("t1", "p2").is_ok());
        assert_eq!(store.prune("nothing-here", &[]).unwrap(), 0);
        store.delete_task("t1").unwrap();
        store.delete_task("t1").unwrap();
        assert!(store.load("t1", "p2").is_err());
    }

    #[test]
    fn rejects_unsafe_ids_and_non_jpegs() {
        let dir = tempfile::tempdir().unwrap();
        let store = PageStore::new(dir.path().to_path_buf());
        assert!(store.save("../x", "p", JPEG).is_err());
        assert!(store.save("t", "a/b", JPEG).is_err());
        assert!(store.save("t", "p", b"%PDF-1.7").is_err());
        assert!(store.delete_task("..").is_err());
    }

    #[test]
    fn reads_only_photos_and_pdfs() {
        let dir = tempfile::tempdir().unwrap();
        let photo = dir.path().join("Budi 1.JPG");
        std::fs::write(&photo, JPEG).unwrap();
        assert_eq!(read_picked(&photo).unwrap(), JPEG);
        let other = dir.path().join("notes.exe");
        std::fs::write(&other, b"x").unwrap();
        assert!(read_picked(&other).is_err());
    }
}
