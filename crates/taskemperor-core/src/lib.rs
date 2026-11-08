//! Read a Taskwarrior 3 replica and turn it into `task export`-shaped JSON.
//!
//! The JSON shape is the contract with the UI: it matches what `task export`
//! prints, so the UI keeps working whatever produces the data.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

use chrono::{DateTime, Utc};
use serde::Serialize;
use serde_json::{Map, Value};
use taskchampion::storage::AccessMode;
use taskchampion::{Replica, SqliteStorage, TaskData};

/// Properties that hold a Unix timestamp in the replica and a
/// `YYYYMMDDTHHMMSSZ` string in `task export`.
const DATE_PROPERTIES: &[&str] = &[
    "due",
    "end",
    "entry",
    "modified",
    "scheduled",
    "start",
    "until",
    "wait",
];

/// Properties that `task export` prints as numbers.
const NUMERIC_PROPERTIES: &[&str] = &["imask"];

const DB_FILE: &str = "taskchampion.sqlite3";

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("replica: {0}")]
    Replica(#[from] taskchampion::Error),
    #[error("io: {0}")]
    Io(#[from] std::io::Error),
}

pub type Result<T> = std::result::Result<T, Error>;

/// One task, shaped like an element of `task export`.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ExportTask(pub Map<String, Value>);

/// A read-only view of the replica directory (`~/.task` by default).
#[derive(Debug, Clone)]
pub struct Store {
    dir: PathBuf,
}

impl Store {
    #[must_use]
    pub fn new(dir: impl Into<PathBuf>) -> Self {
        Self { dir: dir.into() }
    }

    #[must_use]
    pub fn dir(&self) -> &Path {
        &self.dir
    }

    /// Whether a replica database exists in the directory yet.
    #[must_use]
    pub fn has_replica(&self) -> bool {
        self.dir.join(DB_FILE).is_file()
    }

    /// All tasks, deleted ones included (the UI shows recent ones as ended),
    /// in `task export` shape, sorted by uuid.
    ///
    /// The replica is opened read-only for each call, so this never takes a
    /// write lock and is safe next to a running `task` CLI.
    ///
    /// A directory without a replica database yet (before the first `task`
    /// write or sync) has no tasks: the result is empty, and no file is
    /// created. Any other failure to read it (permissions, a corrupt
    /// database) is an error.
    pub async fn export(&self) -> Result<Vec<ExportTask>> {
        match std::fs::metadata(self.dir.join(DB_FILE)) {
            Ok(_) => {}
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
            Err(e) => return Err(e.into()),
        }
        let storage = SqliteStorage::new(&self.dir, AccessMode::ReadOnly, false).await?;
        let mut replica = Replica::new(storage);
        let working_set = replica.working_set().await?;
        let mut tasks: Vec<_> = replica
            .all_task_data()
            .await?
            .into_values()
            .map(|t| {
                let id = working_set.by_uuid(t.get_uuid());
                to_export(&t, id)
            })
            .collect();
        tasks.sort_by(|a, b| a.uuid().cmp(b.uuid()));
        Ok(tasks)
    }

    /// A value that changes whenever the replica is written.
    ///
    /// SQLite in WAL mode writes to the `-wal` file first, so both files are
    /// included. Cheap enough to poll every second.
    pub fn fingerprint(&self) -> Result<Fingerprint> {
        let mut parts = Vec::with_capacity(2);
        for name in [DB_FILE.to_owned(), format!("{DB_FILE}-wal")] {
            match std::fs::metadata(self.dir.join(name)) {
                Ok(meta) => parts.push((meta.modified()?, meta.len())),
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                Err(e) => return Err(e.into()),
            }
        }
        Ok(Fingerprint(parts))
    }
}

/// Opaque change marker returned by [`Store::fingerprint`].
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Fingerprint(Vec<(SystemTime, u64)>);

impl ExportTask {
    #[must_use]
    pub fn uuid(&self) -> &str {
        self.0
            .get("uuid")
            .and_then(Value::as_str)
            .unwrap_or_default()
    }
}

/// Convert one replica task to the `task export` shape.
///
/// Replica keys are flat strings: `tag_<name>`, `annotation_<epoch>` and
/// `dep_<uuid>` are folded into the `tags`, `annotations` and `depends`
/// arrays; dates become `YYYYMMDDTHHMMSSZ`; everything else (user-defined
/// attributes included) passes through as a string.
#[must_use]
pub fn to_export(task: &TaskData, id: Option<usize>) -> ExportTask {
    let mut out = Map::new();
    let mut tags = Vec::new();
    let mut annotations = BTreeMap::new();
    let mut depends = Vec::new();

    for (key, value) in task.iter() {
        if let Some(tag) = key.strip_prefix("tag_") {
            tags.push(Value::from(tag));
        } else if let Some(epoch) = key.strip_prefix("annotation_") {
            if let Ok(epoch) = epoch.parse::<i64>() {
                annotations.insert(epoch, value.clone());
            }
        } else if let Some(dep) = key.strip_prefix("dep_") {
            depends.push(Value::from(dep));
        } else if DATE_PROPERTIES.contains(&key.as_str()) {
            if let Some(date) = format_epoch(value) {
                out.insert(key.clone(), Value::from(date));
            }
        } else if NUMERIC_PROPERTIES.contains(&key.as_str()) {
            let number = value
                .parse::<f64>()
                .map_or_else(|_| Value::from(value.as_str()), Value::from);
            out.insert(key.clone(), number);
        } else {
            out.insert(key.clone(), Value::from(value.as_str()));
        }
    }

    out.insert("uuid".into(), Value::from(task.get_uuid().to_string()));
    // `task export` prints id 0 for tasks outside the working set.
    out.insert("id".into(), Value::from(id.unwrap_or(0)));
    if !tags.is_empty() {
        tags.sort_by(|a, b| a.as_str().cmp(&b.as_str()));
        out.insert("tags".into(), Value::Array(tags));
    }
    if !annotations.is_empty() {
        let list = annotations
            .into_iter()
            .filter_map(|(epoch, description)| {
                let entry = format_epoch(&epoch.to_string())?;
                Some(serde_json::json!({ "entry": entry, "description": description }))
            })
            .collect();
        out.insert("annotations".into(), Value::Array(list));
    }
    if !depends.is_empty() {
        out.insert("depends".into(), Value::Array(depends));
    }
    ExportTask(out)
}

fn format_epoch(value: &str) -> Option<String> {
    let secs = value.parse::<i64>().ok()?;
    let time: DateTime<Utc> = DateTime::from_timestamp(secs, 0)?;
    Some(time.format("%Y%m%dT%H%M%SZ").to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_epoch_like_task_export() {
        assert_eq!(
            format_epoch("1761537190").as_deref(),
            Some("20251027T035310Z")
        );
        assert_eq!(format_epoch("not a number"), None);
    }
}
