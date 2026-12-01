//! The browser itself: a Chromium-based one installed on this computer, started headless with a
//! profile of Soromi's own, and driven over a pipe rather than a debugging port, so nothing else on
//! this computer can reach it. It ends when the pipe does, so it cannot outlive the daemon.

use std::collections::VecDeque;
use std::os::fd::{AsRawFd, OwnedFd};
use std::path::Path;
use std::process::Stdio;
use std::sync::{Arc, Mutex};

use serde_json::{Value, json};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::net::unix::pipe;
use tokio::process::{Child, Command};

use super::cdp::Cdp;

/// How much of what the browser prints is kept, to say why it would not start.
const STDERR_LINES: usize = 6;

/// A running browser. Dropping it stops it.
pub struct Engine {
    pub cdp: Arc<Cdp>,
    /// What pages tell sites they are, without the "Headless" that gets a browser turned away.
    pub user_agent: Option<String>,
    _child: Option<Child>,
}

impl Engine {
    /// An engine on a connection already made, for a test's stand-in browser.
    #[cfg(test)]
    pub fn over(cdp: Arc<Cdp>) -> Self {
        Self {
            cdp,
            user_agent: None,
            _child: None,
        }
    }

    /// Starts the browser at `path` with `profile` as its own, and waits until it answers.
    pub async fn launch(path: &str, profile: &Path) -> Result<Self, String> {
        let _ = std::fs::create_dir_all(profile);
        let failed = |error: std::io::Error| format!("Couldn't start the browser: {error}");

        // The browser reads calls from fd 3 and writes answers to fd 4.
        let (calls_read, calls_write) = std::io::pipe().map_err(failed)?;
        let (answers_read, answers_write) = std::io::pipe().map_err(failed)?;
        let child_read: OwnedFd = calls_read.into();
        let child_write: OwnedFd = answers_write.into();
        let (read_fd, write_fd) = (child_read.as_raw_fd(), child_write.as_raw_fd());

        let mut command = Command::new(path);
        command
            .args(launch_args(profile, is_root()))
            .env_clear()
            .envs(crate::system::child_env())
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .kill_on_drop(true);
        // SAFETY: only async-signal-safe calls between fork and exec. The two ends are first moved
        // out of the way of fds 3 and 4, so neither is overwritten by the other's `dup2`.
        unsafe {
            command.pre_exec(move || {
                let read = libc::fcntl(read_fd, libc::F_DUPFD, 10);
                let write = libc::fcntl(write_fd, libc::F_DUPFD, 10);
                if read < 0 || write < 0 || libc::dup2(read, 3) < 0 || libc::dup2(write, 4) < 0 {
                    return Err(std::io::Error::last_os_error());
                }
                libc::close(read);
                libc::close(write);
                Ok(())
            });
        }
        let mut child = command.spawn().map_err(failed)?;
        // The browser holds its ends now; with ours closed, its exit ends the pipe.
        drop(child_read);
        drop(child_write);

        let said = Arc::new(Mutex::new(VecDeque::new()));
        if let Some(stderr) = child.stderr.take() {
            let said = said.clone();
            tokio::spawn(async move {
                let mut lines = BufReader::new(stderr).lines();
                while let Ok(Some(line)) = lines.next_line().await {
                    let mut said = said.lock().unwrap();
                    if said.len() == STDERR_LINES {
                        said.pop_front();
                    }
                    said.push_back(line);
                }
            });
        }

        let reader = pipe::Receiver::from_owned_fd(answers_read.into()).map_err(failed)?;
        let writer = pipe::Sender::from_owned_fd(calls_write.into()).map_err(failed)?;
        let cdp = Cdp::over(reader, writer);

        let version = cdp
            .call(None, "Browser.getVersion", json!({}))
            .await
            .map_err(|error| {
                let said: Vec<String> = said.lock().unwrap().iter().cloned().collect();
                match said.last() {
                    Some(last) => format!("Couldn't start the browser: {last}"),
                    None => format!("Couldn't start the browser: {error}"),
                }
            })?;
        // Pages report their targets' titles and addresses from here on.
        cdp.call(
            None,
            "Target.setDiscoverTargets",
            json!({ "discover": true }),
        )
        .await?;

        Ok(Self {
            user_agent: user_agent(&version),
            cdp,
            _child: Some(child),
        })
    }
}

/// How the browser is started.
fn launch_args(profile: &Path, root: bool) -> Vec<String> {
    let mut args: Vec<String> = [
        "--headless=new",
        "--remote-debugging-pipe",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-sync",
        "--disable-background-networking",
        "--disable-component-update",
        // Nothing of its own running beside the pages: its extensions, its new-tab page.
        "--disable-extensions",
        "--disable-component-extensions-with-background-pages",
        "--mute-audio",
        "--hide-scrollbars",
        // A page out of sight still draws: it is only ever out of sight, to the browser.
        "--disable-background-timer-throttling",
        "--disable-backgrounding-occluded-windows",
        "--disable-renderer-backgrounding",
    ]
    .iter()
    .map(|arg| arg.to_string())
    .collect();
    args.push(format!("--user-data-dir={}", profile.display()));
    if root {
        // It will not run as root with its sandbox: a container's only user usually is.
        args.push("--no-sandbox".to_string());
    }
    // In place of its new-tab page, which loads things from the web for nobody.
    args.push("about:blank".to_string());
    args
}

fn is_root() -> bool {
    // SAFETY: `geteuid` has no preconditions and cannot fail.
    unsafe { libc::geteuid() == 0 }
}

/// The browser's own user agent, without the word that marks it headless.
fn user_agent(version: &Value) -> Option<String> {
    version
        .get("userAgent")
        .and_then(Value::as_str)
        .map(|agent| agent.replace("HeadlessChrome", "Chrome"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn it_starts_headless_on_a_pipe_with_its_own_profile() {
        let args = launch_args(Path::new("/tmp/profile"), false);
        assert!(args.contains(&"--headless=new".to_string()));
        assert!(args.contains(&"--remote-debugging-pipe".to_string()));
        assert!(args.contains(&"--user-data-dir=/tmp/profile".to_string()));
        assert!(
            !args
                .iter()
                .any(|arg| arg.starts_with("--remote-debugging-port"))
        );
        assert!(!args.contains(&"--no-sandbox".to_string()));
        // As root, as in a container, it needs this to run at all.
        assert!(launch_args(Path::new("/p"), true).contains(&"--no-sandbox".to_string()));
    }

    #[test]
    fn sites_are_not_told_it_is_headless() {
        let version = json!({ "userAgent": "Mozilla/5.0 HeadlessChrome/131.0 Safari/537.36" });
        assert_eq!(
            user_agent(&version).as_deref(),
            Some("Mozilla/5.0 Chrome/131.0 Safari/537.36")
        );
    }
}
