use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use notify_debouncer_mini::notify::{RecommendedWatcher, RecursiveMode};
use notify_debouncer_mini::{DebounceEventResult, Debouncer, new_debouncer};
use tokio::sync::broadcast;

/// Coalesce burst events (saves, git checkouts) into one refresh per directory.
const DEBOUNCE: Duration = Duration::from_millis(300);

/// Watches the directories the file tree currently shows and announces when one changes, so the
/// viewport re-lists just that folder. Watches are non-recursive and only cover directories a
/// viewport has listed (root + expanded folders), never whole trees, so a deep `node_modules`
/// costs nothing until it is opened. A directory is watched for as long as a viewport that listed
/// it is connected, and let go when the last one leaves. Best-effort: if the OS watcher cannot
/// start, listings simply stay on-demand (the prior behavior).
pub struct DirectoryWatcher {
    debouncer: Mutex<Option<Debouncer<RecommendedWatcher>>>,
    /// Absolute watched directory -> the listing it backs and who is looking at it.
    watched: Arc<Mutex<HashMap<PathBuf, Watched>>>,
}

/// One watched directory.
struct Watched {
    workspace: String,
    /// The path of the listing, relative to the workspace.
    path: String,
    /// The viewports that listed it.
    viewers: HashSet<u64>,
}

impl DirectoryWatcher {
    /// Builds a watcher that sends `(workspace, path)` on `changes` whenever a watched dir changes.
    pub fn new(changes: broadcast::Sender<(String, String)>) -> Self {
        let watched: Arc<Mutex<HashMap<PathBuf, Watched>>> = Arc::new(Mutex::new(HashMap::new()));
        let lookup = watched.clone();
        let debouncer = new_debouncer(DEBOUNCE, move |result: DebounceEventResult| {
            let Ok(events) = result else {
                return;
            };
            let map = lookup.lock().unwrap();
            let mut fired: HashSet<(String, String)> = HashSet::new();
            for event in events {
                // A non-recursive watch on D reports D itself or an entry directly in it, so the
                // affected watched dir is the event path or its parent.
                let dir = if map.contains_key(&event.path) {
                    Some(event.path.clone())
                } else {
                    event
                        .path
                        .parent()
                        .filter(|parent| map.contains_key(*parent))
                        .map(Path::to_path_buf)
                };
                if let Some(watched) = dir.and_then(|dir| map.get(&dir))
                    && fired.insert((watched.workspace.clone(), watched.path.clone()))
                {
                    let _ = changes.send((watched.workspace.clone(), watched.path.clone()));
                }
            }
        })
        .ok();
        Self {
            debouncer: Mutex::new(debouncer),
            watched,
        }
    }

    /// Watches `dir` (the directory backing `workspace`'s `path` listing) for `viewer`, starting
    /// the watch if nobody had it yet.
    pub fn watch(&self, viewer: u64, workspace: &str, path: &str, dir: &Path) {
        let dir = dir.to_path_buf();
        {
            let mut map = self.watched.lock().unwrap();
            if let Some(watched) = map.get_mut(&dir) {
                watched.viewers.insert(viewer);
                return;
            }
            map.insert(
                dir.clone(),
                Watched {
                    workspace: workspace.to_string(),
                    path: path.to_string(),
                    viewers: HashSet::from([viewer]),
                },
            );
        }
        if let Some(debouncer) = self.debouncer.lock().unwrap().as_mut() {
            let _ = debouncer.watcher().watch(&dir, RecursiveMode::NonRecursive);
        }
    }

    /// A viewport left: stops watching the directories only it was looking at.
    pub fn release_viewer(&self, viewer: u64) {
        let mut removed = Vec::new();
        {
            let mut map = self.watched.lock().unwrap();
            map.retain(|dir, watched| {
                watched.viewers.remove(&viewer);
                let keep = !watched.viewers.is_empty();
                if !keep {
                    removed.push(dir.clone());
                }
                keep
            });
        }
        if let Some(debouncer) = self.debouncer.lock().unwrap().as_mut() {
            for dir in removed {
                let _ = debouncer.watcher().unwatch(&dir);
            }
        }
    }

    /// Stops watching every directory belonging to a workspace (it was removed).
    pub fn unwatch_workspace(&self, workspace: &str) {
        let mut removed = Vec::new();
        {
            let mut map = self.watched.lock().unwrap();
            map.retain(|dir, watched| {
                let keep = watched.workspace != workspace;
                if !keep {
                    removed.push(dir.clone());
                }
                keep
            });
        }
        if let Some(debouncer) = self.debouncer.lock().unwrap().as_mut() {
            for dir in removed {
                let _ = debouncer.watcher().unwatch(&dir);
            }
        }
    }
}
