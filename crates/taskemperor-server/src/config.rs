//! The optional config file (`~/.config/taskemperor/config.toml`).
//!
//! ```toml
//! # Card colours of projects, by palette name. Each whole path is a project
//! # of its own: `home.garden` does not take `home`'s colour. Top-level
//! # projects named here come first on the project board, in this order; the
//! # others follow by name. Unlisted paths take a colour from a hash of the path.
//! [projects]
//! home = "green"
//! "home.garden" = "yellow"
//! work = "blue"
//!
//! # A table is the same as dotted names: work.mail, work.review.
//! [projects.work]
//! mail = "teal"
//! review = "purple"
//! ```
//!
//! `work = "blue"` and `[projects.work]` cannot both appear (TOML allows one
//! value per key); write the sub-projects as quoted `"work.mail"` then.

use std::path::{Path, PathBuf};

use anyhow::{Context, bail};
use indexmap::IndexMap;
use serde::{Deserialize, Serialize};

/// The palette's colour names. The values live in the web UI (`web/src/palette.ts`);
/// keep the two lists in step.
pub const PALETTE: &[&str] = &[
    "gray", "brown", "orange", "yellow", "green", "teal", "blue", "purple", "pink", "red", "black",
];

#[derive(Debug, Default, Deserialize)]
#[serde(deny_unknown_fields)]
struct File {
    #[serde(default)]
    projects: IndexMap<String, Entry>,
}

/// A colour, or a table of sub-projects (`[projects.work]`).
#[derive(Debug, Deserialize)]
#[serde(untagged)]
enum Entry {
    Color(String),
    Table(IndexMap<String, Entry>),
}

/// Depth-first, in the file's order: `work.mail`, `work.review`.
fn flatten(prefix: &str, entries: IndexMap<String, Entry>, out: &mut Vec<(String, String)>) {
    for (key, entry) in entries {
        let name = if prefix.is_empty() {
            key
        } else {
            format!("{prefix}.{key}")
        };
        match entry {
            Entry::Color(color) => out.push((name, color)),
            Entry::Table(sub) => flatten(&name, sub, out),
        }
    }
}

/// What the UI receives from `GET /api/config`.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct Config {
    /// Project paths with a set colour, in the file's order.
    pub projects: Vec<ProjectColor>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ProjectColor {
    pub name: String,
    pub color: String,
}

impl Config {
    /// Read the file at `path`. A missing file is an empty config.
    pub fn load(path: &Path) -> anyhow::Result<Self> {
        let text = match std::fs::read_to_string(path) {
            Ok(text) => text,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Self::default()),
            Err(e) => return Err(e).with_context(|| format!("read {}", path.display())),
        };
        Self::parse(&text).with_context(|| format!("config {}", path.display()))
    }

    fn parse(text: &str) -> anyhow::Result<Self> {
        let file: File = toml::from_str(text)?;
        let mut flat = Vec::new();
        flatten("", file.projects, &mut flat);
        let mut projects = Vec::with_capacity(flat.len());
        for (name, color) in flat {
            if !PALETTE.contains(&color.as_str()) {
                bail!(
                    "projects.{name}: unknown colour {color:?} (one of: {})",
                    PALETTE.join(", ")
                );
            }
            projects.push(ProjectColor { name, color });
        }
        Ok(Self { projects })
    }
}

/// `$XDG_CONFIG_HOME/taskemperor/config.toml`, else `~/.config/taskemperor/config.toml`.
#[must_use]
pub fn default_path() -> Option<PathBuf> {
    let base = std::env::var_os("XDG_CONFIG_HOME")
        .filter(|v| !v.is_empty())
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("HOME").map(|home| PathBuf::from(home).join(".config")))?;
    Some(base.join("taskemperor").join("config.toml"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_the_file_order() {
        let config = Config::parse("[projects]\nwork = \"blue\"\nhome = \"green\"\n").unwrap();
        let names: Vec<_> = config.projects.iter().map(|p| p.name.as_str()).collect();
        assert_eq!(names, ["work", "home"]);
        assert_eq!(config.projects[0].color, "blue");
    }

    #[test]
    fn flattens_sub_project_tables() {
        let config = Config::parse(
            "[projects]\nhome = \"green\"\n\"home.garden\" = \"yellow\"\n\n[projects.work]\nmail = \"teal\"\nreview.deep = \"red\"\n",
        )
        .unwrap();
        let pairs: Vec<_> = config
            .projects
            .iter()
            .map(|p| (p.name.as_str(), p.color.as_str()))
            .collect();
        assert_eq!(
            pairs,
            [
                ("home", "green"),
                ("home.garden", "yellow"),
                ("work.mail", "teal"),
                ("work.review.deep", "red"),
            ]
        );
        assert!(Config::parse("[projects.work]\nmail = \"chartreuse\"\n").is_err());
    }

    #[test]
    fn rejects_unknown_colours_and_keys() {
        assert!(Config::parse("[projects]\nwork = \"#ff0000\"\n").is_err());
        assert!(Config::parse("[colours]\nwork = \"blue\"\n").is_err());
    }

    #[test]
    fn a_missing_file_is_empty() {
        let dir = tempfile::tempdir().unwrap();
        let config = Config::load(&dir.path().join("none.toml")).unwrap();
        assert_eq!(config, Config::default());
    }
}
