use std::cmp::Ordering;
use std::fs;
use std::path::Path;

use ignore::gitignore::{Gitignore, GitignoreBuilder};
use soromi_protocol::{DirEntry, EntryKind};

use super::paths::resolve_within;

/// Lists a directory within a workspace, read-only. An empty path lists the workspace's
/// declared folders as top-level nodes, except a single `.` folder (the whole work folder),
/// which lists the root's own contents. Any other path is read from disk, guarded against
/// escaping the workspace root. Directories sort before files, then alphabetically. Each entry
/// carries whether it is dimmed (`ignored`): git-ignored entries and dot-prefixed ones (`.git`,
/// `.env`, …) are both shown but dimmed. The declared workspace folders are always listed.
pub fn list_directory(root: &Path, folders: &[String], path: &str) -> Vec<DirEntry> {
    let ignore = build_gitignore(root);

    if path.is_empty() || path == "." {
        if folders.len() == 1 && folders[0] == "." {
            return read_entries(root, &ignore);
        }
        // Skip declared folders that no longer exist on disk (e.g. deleted since the space
        // was created), so the tree never shows a phantom node.
        return folders
            .iter()
            .filter(|name| root.join(name).is_dir())
            .map(|name| DirEntry {
                name: name.clone(),
                kind: EntryKind::Dir,
                ignored: is_ignored(&ignore, &root.join(name), true),
            })
            .collect();
    }

    match resolve_within(root, path) {
        Some(target) => read_entries(&target, &ignore),
        None => Vec::new(),
    }
}

fn read_entries(target: &Path, ignore: &Gitignore) -> Vec<DirEntry> {
    let Ok(read_dir) = fs::read_dir(target) else {
        return Vec::new();
    };
    let mut entries: Vec<DirEntry> = read_dir
        .filter_map(|entry| entry.ok())
        .map(|entry| {
            let is_dir = entry.file_type().map(|t| t.is_dir()).unwrap_or(false);
            let name = entry.file_name().to_string_lossy().into_owned();
            // Dot-prefixed entries (.git, .env, .vscode, …) are shown but dimmed — like git-ignored
            // ones (node_modules) — so they're visible without cluttering the eye.
            let ignored = name.starts_with('.') || is_ignored(ignore, &entry.path(), is_dir);
            DirEntry {
                name,
                kind: if is_dir {
                    EntryKind::Dir
                } else {
                    EntryKind::File
                },
                ignored,
            }
        })
        .collect();
    entries.sort_by(by_dirs_then_name);
    entries
}

fn is_ignored(ignore: &Gitignore, path: &Path, is_dir: bool) -> bool {
    ignore.matched_path_or_any_parents(path, is_dir).is_ignore()
}

/// Builds a gitignore matcher from the workspace root's `.gitignore` (and `.git/info/exclude`
/// if the root is a repo). Nested `.gitignore` files below the root are not merged: this is a
/// visual hint, not git's exact resolution.
///
/// A folder is listed again whenever it changes on disk, which during a build is several times a
/// second, so the matcher built for a root is kept until one of its two files changes.
fn build_gitignore(root: &Path) -> Gitignore {
    let gitignore = root.join(".gitignore");
    let exclude = root.join(".git").join("info").join("exclude");
    let written = (modified(&gitignore), modified(&exclude));
    if let Ok(built) = BUILT.lock()
        && let Some((known, matcher)) = built.get(root)
        && *known == written
    {
        return matcher.clone();
    }
    let mut builder = GitignoreBuilder::new(root);
    if written.0.is_some() {
        let _ = builder.add(gitignore);
    }
    if written.1.is_some() {
        let _ = builder.add(exclude);
    }
    let matcher = builder.build().unwrap_or_else(|_| Gitignore::empty());
    if let Ok(mut built) = BUILT.lock() {
        built.insert(root.to_path_buf(), (written, matcher.clone()));
    }
    matcher
}

/// When each root's ignore files were last written (`None` for one that is not there), and the
/// matcher built from them.
type Built = (
    (Option<std::time::SystemTime>, Option<std::time::SystemTime>),
    Gitignore,
);
static BUILT: std::sync::LazyLock<
    std::sync::Mutex<std::collections::HashMap<std::path::PathBuf, Built>>,
> = std::sync::LazyLock::new(Default::default);

/// When a file was last written, if it is a file that is there.
fn modified(path: &Path) -> Option<std::time::SystemTime> {
    let meta = fs::metadata(path).ok()?;
    meta.is_file().then(|| meta.modified().ok()).flatten()
}

fn by_dirs_then_name(a: &DirEntry, b: &DirEntry) -> Ordering {
    match (a.kind, b.kind) {
        (EntryKind::Dir, EntryKind::File) => Ordering::Less,
        (EntryKind::File, EntryKind::Dir) => Ordering::Greater,
        _ => a.name.cmp(&b.name),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use tempfile::{TempDir, tempdir};

    fn setup() -> TempDir {
        let dir = tempdir().unwrap();
        fs::create_dir_all(dir.path().join("api/src")).unwrap();
        fs::create_dir_all(dir.path().join("web")).unwrap();
        fs::write(dir.path().join("api/package.json"), "{}").unwrap();
        fs::write(dir.path().join("api/src/index.ts"), "").unwrap();
        dir
    }

    fn folder(name: &str) -> DirEntry {
        DirEntry {
            name: name.into(),
            kind: EntryKind::Dir,
            ignored: false,
        }
    }

    fn file(name: &str) -> DirEntry {
        DirEntry {
            name: name.into(),
            kind: EntryKind::File,
            ignored: false,
        }
    }

    #[test]
    fn lists_the_folders_at_the_root() {
        let dir = setup();
        assert_eq!(
            list_directory(dir.path(), &["api".into(), "web".into()], ""),
            vec![folder("api"), folder("web")]
        );
    }

    #[test]
    fn flags_git_ignored_entries() {
        let dir = tempdir().unwrap();
        fs::write(dir.path().join(".gitignore"), "node_modules/\ndist\n").unwrap();
        fs::create_dir_all(dir.path().join("node_modules")).unwrap();
        fs::create_dir_all(dir.path().join("src")).unwrap();
        fs::write(dir.path().join("dist"), "").unwrap();

        let entries = list_directory(dir.path(), &["."].map(String::from), "");
        let ignored = |name: &str| entries.iter().find(|e| e.name == name).unwrap().ignored;
        assert!(ignored("node_modules"));
        assert!(ignored("dist"));
        assert!(!ignored("src"));
    }

    #[test]
    fn shows_dot_prefixed_entries_dimmed() {
        let dir = tempdir().unwrap();
        fs::create_dir_all(dir.path().join(".git")).unwrap();
        fs::create_dir_all(dir.path().join("src")).unwrap();
        fs::write(dir.path().join(".env"), "").unwrap();
        fs::write(dir.path().join("readme.md"), "").unwrap();

        let entries = list_directory(dir.path(), &[".".into()], "");
        let by_name = |name: &str| entries.iter().find(|e| e.name == name).unwrap();
        // Dot-prefixed entries are present but dimmed; ordinary entries are not dimmed.
        assert!(by_name(".git").ignored);
        assert!(by_name(".env").ignored);
        assert!(!by_name("src").ignored);
        assert!(!by_name("readme.md").ignored);
        // Dirs still sort before files, so `.git`/`src` precede `.env`/`readme.md`.
        assert_eq!(
            entries.iter().map(|e| e.name.as_str()).collect::<Vec<_>>(),
            vec![".git", "src", ".env", "readme.md"]
        );
    }

    #[test]
    fn filters_out_declared_folders_that_no_longer_exist() {
        let dir = setup();
        assert_eq!(
            list_directory(dir.path(), &["api".into(), "gone".into()], ""),
            vec![folder("api")]
        );
    }

    #[test]
    fn lists_the_root_contents_when_the_only_folder_is_dot() {
        let dir = setup();
        // The `.` space lists the root's own contents (both real folders here).
        assert_eq!(
            list_directory(dir.path(), &[".".into()], ""),
            vec![folder("api"), folder("web")]
        );
    }

    #[test]
    fn reads_a_directory_dirs_before_files() {
        let dir = setup();
        assert_eq!(
            list_directory(dir.path(), &["api".into()], "api"),
            vec![folder("src"), file("package.json")]
        );
    }

    #[test]
    fn returns_nothing_for_a_path_that_escapes_the_root() {
        let dir = setup();
        assert_eq!(
            list_directory(dir.path(), &["api".into()], "../.."),
            Vec::<DirEntry>::new()
        );
    }

    #[test]
    fn returns_nothing_for_a_missing_directory() {
        let dir = setup();
        assert_eq!(
            list_directory(dir.path(), &["api".into()], "api/nope"),
            Vec::<DirEntry>::new()
        );
    }
}
