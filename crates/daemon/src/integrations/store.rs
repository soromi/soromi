//! Changing a file another program also writes: read, change, and put back whole (a temp file
//! renamed over it), never half written and never over a change made meanwhile. An agent that
//! locks its file has its lock taken too.

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant, SystemTime};

/// When a lock nobody refreshed counts as left behind (what Claude's own locking goes by).
const STALE: Duration = Duration::from_secs(10);
/// How long to wait for a lock: past a stale one, at least.
const PATIENCE: Duration = Duration::from_secs(15);

/// Puts what `change` makes of the file's text in its place (`""` when there is no file yet);
/// `None` leaves it as it is. Asked again when the file changed meanwhile. A file made new is
/// readable by its owner alone; one there keeps its permissions.
pub fn update(
    path: &Path,
    lock: bool,
    mut change: impl FnMut(&str) -> anyhow::Result<Option<String>>,
) -> anyhow::Result<()> {
    // Through a link to the file itself, which a rename would otherwise replace.
    let path = fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let _lock = if lock { Some(Lock::take(&path)?) } else { None };
    for _ in 0..20 {
        let before = read(&path)?;
        let Some(after) = change(before.as_deref().unwrap_or_default())? else {
            return Ok(());
        };
        let partial = write_beside(&path, &after)?;
        if read(&path)? != before {
            let _ = fs::remove_file(&partial);
            continue;
        }
        if let Err(error) = fs::rename(&partial, &path) {
            let _ = fs::remove_file(&partial);
            return Err(error.into());
        }
        return Ok(());
    }
    anyhow::bail!("it keeps changing; try again")
}

/// The file's text, or `""` when there is none.
pub fn text(path: &Path) -> anyhow::Result<String> {
    Ok(read(path)?.unwrap_or_default())
}

fn read(path: &Path) -> std::io::Result<Option<String>> {
    match fs::read_to_string(path) {
        Ok(text) => Ok(Some(text)),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error),
    }
}

fn write_beside(path: &Path, text: &str) -> std::io::Result<PathBuf> {
    static NEXT: AtomicU64 = AtomicU64::new(0);
    let mut name = path.file_name().unwrap_or_default().to_os_string();
    name.push(format!(
        ".soromi.{}.{}",
        std::process::id(),
        NEXT.fetch_add(1, Ordering::Relaxed)
    ));
    let partial = path.with_file_name(name);
    let mut options = fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    let written = options.open(&partial).and_then(|mut file| {
        file.write_all(text.as_bytes())?;
        if let Ok(there) = fs::metadata(path) {
            file.set_permissions(there.permissions())?;
        }
        file.sync_all()
    });
    if let Err(error) = written {
        let _ = fs::remove_file(&partial);
        return Err(error);
    }
    Ok(partial)
}

/// `<file>.lock`, a directory: whoever makes it has the file. Let go when dropped.
struct Lock(PathBuf);

impl Lock {
    fn take(path: &Path) -> anyhow::Result<Self> {
        let mut name = path.file_name().unwrap_or_default().to_os_string();
        name.push(".lock");
        let dir = path.with_file_name(name);
        let until = Instant::now() + PATIENCE;
        loop {
            match fs::create_dir(&dir) {
                Ok(()) => return Ok(Self(dir)),
                Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => {}
                Err(error) => return Err(error.into()),
            }
            let left_behind = fs::metadata(&dir)
                .and_then(|there| there.modified())
                .ok()
                .and_then(|at| SystemTime::now().duration_since(at).ok())
                .is_some_and(|age| age > STALE);
            if left_behind {
                let _ = fs::remove_dir(&dir);
                continue;
            }
            if Instant::now() > until {
                anyhow::bail!("the agent is busy writing it; try again");
            }
            std::thread::sleep(Duration::from_millis(40));
        }
    }
}

impl Drop for Lock {
    fn drop(&mut self) {
        let _ = fs::remove_dir(&self.0);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_file_is_replaced_whole_keeping_its_permissions_and_links() {
        let dir = tempfile::tempdir().unwrap();
        let real = dir.path().join("real.json");
        update(&real, true, |text| Ok(Some(format!("{text}a")))).unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = |p: &Path| fs::metadata(p).unwrap().permissions().mode() & 0o777;
            assert_eq!(mode(&real), 0o600);
            fs::set_permissions(&real, fs::Permissions::from_mode(0o640)).unwrap();
            let link = dir.path().join("link.json");
            std::os::unix::fs::symlink(&real, &link).unwrap();
            update(&link, true, |text| Ok(Some(format!("{text}b")))).unwrap();
            assert!(fs::symlink_metadata(&link).unwrap().is_symlink());
            assert_eq!(mode(&real), 0o640);
            assert_eq!(text(&real).unwrap(), "ab");
            fs::remove_file(link).unwrap();
        }
        // Nothing to change, or a change that fails: the file stays, and nothing is left beside.
        update(&real, true, |_| Ok(None)).unwrap();
        assert!(update(&real, true, |_| anyhow::bail!("no")).is_err());
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
    }

    #[test]
    fn a_change_made_meanwhile_is_not_lost() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("f");
        fs::write(&path, "1").unwrap();
        let mut first = true;
        update(&path, false, |text| {
            if std::mem::take(&mut first) {
                fs::write(&path, "1+theirs").unwrap();
            }
            Ok(Some(format!("{text}+ours")))
        })
        .unwrap();
        assert_eq!(text(&path).unwrap(), "1+theirs+ours");
    }

    #[test]
    fn a_held_lock_is_waited_for() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("f");
        let lock = dir.path().join("f.lock");
        fs::write(&path, "").unwrap();
        fs::create_dir(&lock).unwrap();
        let release = lock.clone();
        let holder = std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(200));
            fs::remove_dir(release).unwrap();
        });
        let started = Instant::now();
        update(&path, true, |_| Ok(Some("x".into()))).unwrap();
        assert!(started.elapsed() >= Duration::from_millis(150));
        holder.join().unwrap();
        assert!(!lock.exists());
    }
}
