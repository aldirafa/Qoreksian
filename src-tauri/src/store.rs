//! Things the teacher keeps on this laptop (saved rubrics, class tasks, class lists), as
//! one JSON file each in a folder of the app's data folder. The frontend owns their
//! shape; here each is stored as given, keyed by its `id`.

use std::path::PathBuf;

use serde_json::Value;

use crate::error::{AppError, Result};

pub struct JsonStore {
    dir: PathBuf,
}

impl JsonStore {
    pub fn new(dir: PathBuf) -> Self {
        Self { dir }
    }

    fn path(&self, id: &str) -> Result<PathBuf> {
        let ok = !id.is_empty()
            && id.len() <= 64
            && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
        if !ok {
            return Err(AppError::InvalidFile(format!("bad id: {id}")));
        }
        Ok(self.dir.join(format!("{id}.json")))
    }

    /// Everything saved, most recently saved first. Unreadable files are skipped.
    pub fn list(&self) -> Vec<Value> {
        let Ok(entries) = std::fs::read_dir(&self.dir) else {
            return Vec::new();
        };
        let mut items: Vec<Value> = entries
            .flatten()
            .filter(|e| e.path().extension().is_some_and(|x| x == "json"))
            .filter_map(|e| std::fs::read(e.path()).ok())
            .filter_map(|b| serde_json::from_slice::<Value>(&b).ok())
            .filter(|v| v.get("id").and_then(Value::as_str).is_some())
            .collect();
        let saved = |v: &Value| v.get("savedAt").and_then(Value::as_u64).unwrap_or(0);
        items.sort_by_key(|v| std::cmp::Reverse(saved(v)));
        items
    }

    /// Saves (or replaces) an item and stamps it with the time it was saved.
    pub fn save(&self, mut item: Value) -> Result<Value> {
        let id = item
            .get("id")
            .and_then(Value::as_str)
            .ok_or_else(|| AppError::InvalidFile("no id".into()))?
            .to_string();
        let path = self.path(&id)?;
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);
        item["savedAt"] = now.into();
        std::fs::create_dir_all(&self.dir)?;
        // Write then rename, so a crash never leaves half a file.
        let tmp = path.with_extension("json.tmp");
        std::fs::write(&tmp, serde_json::to_vec_pretty(&item).expect("valid JSON"))?;
        std::fs::rename(&tmp, &path)?;
        Ok(item)
    }

    pub fn delete(&self, id: &str) -> Result<()> {
        match std::fs::remove_file(self.path(id)?) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.into()),
            _ => Ok(()),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn saves_lists_and_deletes() {
        let dir = tempfile::tempdir().unwrap();
        let store = JsonStore::new(dir.path().join("rubrics"));
        assert!(store.list().is_empty());
        store.save(json!({"id": "a1", "name": "Esai IPA"})).unwrap();
        std::thread::sleep(std::time::Duration::from_millis(5));
        store.save(json!({"id": "b2", "name": "Esai IPS"})).unwrap();
        let names: Vec<_> = store.list().iter().map(|r| r["name"].clone()).collect();
        assert_eq!(names, vec![json!("Esai IPS"), json!("Esai IPA")]);
        store.delete("a1").unwrap();
        store.delete("a1").unwrap();
        assert_eq!(store.list().len(), 1);
    }

    #[test]
    fn rejects_unsafe_ids() {
        let dir = tempfile::tempdir().unwrap();
        let store = JsonStore::new(dir.path().to_path_buf());
        assert!(store.save(json!({"id": "../x"})).is_err());
        assert!(store.save(json!({"name": "no id"})).is_err());
        assert!(store.delete("a/b").is_err());
    }
}
