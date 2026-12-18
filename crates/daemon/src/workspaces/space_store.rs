use std::fs;
use std::path::PathBuf;

use super::config::PersistedSpace;
use crate::home::soromi_home;

fn spaces_file() -> PathBuf {
    soromi_home().join("spaces.json")
}

/// Loads persisted spaces; returns `[]` if the file is missing or invalid.
pub fn load_spaces() -> Vec<PersistedSpace> {
    let Ok(raw) = fs::read_to_string(spaces_file()) else {
        return Vec::new();
    };
    serde_json::from_str(&raw).unwrap_or_default()
}

/// Writes the current spaces to disk under `~/.soromi/` (or `SOROMI_HOME`).
pub fn save_spaces(spaces: &[PersistedSpace]) {
    // One save at a time, each written beside the file and moved over it whole. Written in place,
    // two saves at once (two tabs changing together) could each empty the file and then write it,
    // the shorter one leaving the end of the longer behind it: a file that no longer reads, and
    // every workspace gone at the next start.
    static SAVING: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let _one = SAVING
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    let file = spaces_file();
    if let Some(parent) = file.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let Ok(json) = serde_json::to_string_pretty(spaces) else {
        return;
    };
    let partial = file.with_extension(format!("json.{}.partial", std::process::id()));
    if fs::write(&partial, format!("{json}\n")).is_ok() && fs::rename(&partial, &file).is_err() {
        let _ = fs::remove_file(&partial);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[serial_test::serial]
    fn round_trips_spaces_through_disk() {
        let home = tempfile::tempdir().unwrap();
        crate::home::set_soromi_home(Some(home.path().to_path_buf()));

        assert!(load_spaces().is_empty());
        let spaces = vec![PersistedSpace {
            name: "kazomi".into(),
            folders: vec![".".into()],
            root: "/w/kazomi".into(),
            accounts: vec![soromi_protocol::AgentAccount {
                id: "personal".into(),
                agent: "claude".into(),
            }],
            sessions: vec![crate::workspaces::config::SessionSpec {
                account: None,
                id: "s1".into(),
                agent: "claude".into(),
                title: None,
                resume_id: None,
                mode: soromi_protocol::SessionMode::Terminal,
                permission_mode: soromi_protocol::PermissionMode::default(),
                model: None,
                effort: None,
                pinned: None,
            }],
            instructions: None,
            color: None,
            agent: None,
            account: None,
        }];
        save_spaces(&spaces);
        assert_eq!(load_spaces(), spaces);

        crate::home::set_soromi_home(None);
    }

    #[test]
    #[serial_test::serial]
    fn saves_at_the_same_time_leave_a_file_that_reads() {
        let home = tempfile::tempdir().unwrap();
        crate::home::set_soromi_home(Some(home.path().to_path_buf()));
        let space = |name: &str, tabs: usize| PersistedSpace {
            name: name.into(),
            folders: vec![".".into()],
            root: format!("/w/{name}"),
            accounts: Vec::new(),
            sessions: (0..tabs)
                .map(|i| crate::workspaces::config::SessionSpec {
                    id: format!("tab-{i}"),
                    agent: "claude".into(),
                    account: None,
                    title: Some("a title long enough to make the files differ".into()),
                    resume_id: None,
                    mode: Default::default(),
                    permission_mode: Default::default(),
                    model: None,
                    effort: None,
                    pinned: None,
                })
                .collect(),
            instructions: None,
            color: None,
            agent: None,
            account: None,
        };
        save_spaces(&[space("w", 2)]);
        let done = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
        // Whoever reads the file meanwhile (the daemon starting, say) only ever finds a whole one.
        let reader = {
            let done = done.clone();
            std::thread::spawn(move || {
                let mut torn = 0;
                while !done.load(std::sync::atomic::Ordering::Relaxed) {
                    let text = fs::read_to_string(spaces_file()).unwrap_or_default();
                    if serde_json::from_str::<Vec<PersistedSpace>>(&text).is_err() {
                        torn += 1;
                    }
                }
                torn
            })
        };
        let threads: Vec<_> = (0..8)
            .map(|i| {
                let spaces = vec![space("w", if i % 2 == 0 { 40 } else { 2 })];
                std::thread::spawn(move || {
                    for _ in 0..25 {
                        save_spaces(&spaces);
                    }
                })
            })
            .collect();
        for thread in threads {
            thread.join().unwrap();
        }
        done.store(true, std::sync::atomic::Ordering::Relaxed);
        assert_eq!(
            reader.join().unwrap(),
            0,
            "a read found the file half written"
        );

        let text = fs::read_to_string(spaces_file()).unwrap();
        assert!(serde_json::from_str::<Vec<PersistedSpace>>(&text).is_ok());
        assert_eq!(load_spaces().len(), 1);
        crate::home::set_soromi_home(None);
    }
}
