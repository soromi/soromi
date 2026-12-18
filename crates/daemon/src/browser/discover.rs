//! Finding the Chromium-based browsers installed on this computer: where each one installs itself
//! on a Mac, and the commands they are run by on Linux. `SOROMI_BROWSER` names one anywhere else
//! (a server's own build, say), ahead of the rest.

use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::Duration;

use soromi_protocol::BrowserInstall;

/// The Mac's: each browser's name and its executable inside its app bundle.
const MAC_APPS: [(&str, &str); 5] = [
    (
        "Google Chrome",
        "Google Chrome.app/Contents/MacOS/Google Chrome",
    ),
    (
        "Microsoft Edge",
        "Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    ),
    ("Brave", "Brave Browser.app/Contents/MacOS/Brave Browser"),
    ("Chromium", "Chromium.app/Contents/MacOS/Chromium"),
    ("Vivaldi", "Vivaldi.app/Contents/MacOS/Vivaldi"),
];

/// Linux's: each browser's name and the commands it is installed as, by distribution.
const LINUX_COMMANDS: [(&str, &[&str]); 5] = [
    ("Google Chrome", &["google-chrome-stable", "google-chrome"]),
    (
        "Microsoft Edge",
        &["microsoft-edge-stable", "microsoft-edge"],
    ),
    ("Brave", &["brave-browser", "brave"]),
    ("Chromium", &["chromium", "chromium-browser"]),
    ("Vivaldi", &["vivaldi-stable", "vivaldi"]),
];

/// How long a browser may take to say its version.
const VERSION_LIMIT: Duration = Duration::from_secs(5);

/// The Chromium-based browsers installed here, in order of preference, each once.
pub fn installed() -> Vec<BrowserInstall> {
    let mut found: Vec<(String, PathBuf)> = Vec::new();
    if let Some(path) = std::env::var_os("SOROMI_BROWSER").map(PathBuf::from)
        && is_executable(&path)
    {
        found.push((name_of(&path), path));
    }
    found.extend(candidates());

    let mut seen = Vec::new();
    found
        .into_iter()
        .filter(|(_, path)| {
            let fresh = !seen.contains(path);
            seen.push(path.clone());
            fresh
        })
        .map(|(name, path)| BrowserInstall {
            version: version_of(&path),
            name,
            path: path.to_string_lossy().into_owned(),
        })
        .collect()
}

/// Where this system's browsers would be, that are there.
fn candidates() -> Vec<(String, PathBuf)> {
    if cfg!(target_os = "macos") {
        let mut roots = vec![PathBuf::from("/Applications")];
        if let Some(home) = dirs::home_dir() {
            roots.push(home.join("Applications"));
        }
        roots
            .iter()
            .flat_map(|root| {
                MAC_APPS
                    .iter()
                    .map(move |(name, inside)| (name.to_string(), root.join(inside)))
            })
            .filter(|(_, path)| is_executable(path))
            .collect()
    } else {
        LINUX_COMMANDS
            .iter()
            .filter_map(|(name, commands)| {
                commands
                    .iter()
                    .find_map(|command| on_path(command))
                    .map(|path| (name.to_string(), path))
            })
            .collect()
    }
}

/// A command's executable on this process's `PATH`.
fn on_path(command: &str) -> Option<PathBuf> {
    std::env::split_paths(&std::env::var_os("PATH")?)
        .map(|dir| dir.join(command))
        .find(|path| is_executable(path))
}

fn is_executable(path: &Path) -> bool {
    use std::os::unix::fs::PermissionsExt;
    std::fs::metadata(path)
        .is_ok_and(|meta| meta.is_file() && meta.permissions().mode() & 0o111 != 0)
}

/// What to call a browser named only by its path: its file's name.
fn name_of(path: &Path) -> String {
    path.file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_else(|| "Browser".to_string())
}

/// The version each browser said it was, with when its executable was last changed: asking means
/// running it, and the browsers are looked for every time a client connects. One that is updated
/// has a new executable, and is asked again.
static VERSIONS: std::sync::LazyLock<
    std::sync::Mutex<std::collections::HashMap<PathBuf, (std::time::SystemTime, String)>>,
> = std::sync::LazyLock::new(Default::default);

/// The browser's version, asked of it once for each build of it that is found.
fn version_of(path: &Path) -> Option<String> {
    let modified = std::fs::metadata(path)
        .and_then(|meta| meta.modified())
        .ok();
    if let Some(modified) = modified
        && let Ok(versions) = VERSIONS.lock()
        && let Some((known, version)) = versions.get(path)
        && *known == modified
    {
        return Some(version.clone());
    }
    let version = ask_version(path)?;
    if let Some(modified) = modified
        && let Ok(mut versions) = VERSIONS.lock()
    {
        versions.insert(path.to_path_buf(), (modified, version.clone()));
    }
    Some(version)
}

/// The browser's version, as it says it (`Google Chrome 131.0.6778.86` gives `131.0.6778.86`).
fn ask_version(path: &Path) -> Option<String> {
    let mut child = Command::new(path)
        .arg("--version")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .ok()?;
    let deadline = std::time::Instant::now() + VERSION_LIMIT;
    loop {
        match child.try_wait() {
            Ok(Some(_)) => break,
            Ok(None) if std::time::Instant::now() < deadline => {
                std::thread::sleep(Duration::from_millis(25))
            }
            _ => {
                let _ = child.kill();
                return None;
            }
        }
    }
    let mut output = String::new();
    use std::io::Read;
    child.stdout.take()?.read_to_string(&mut output).ok()?;
    version_in(&output)
}

/// The version number in a browser's `--version` line.
fn version_in(line: &str) -> Option<String> {
    line.split_whitespace()
        .find(|word| word.chars().next().is_some_and(|c| c.is_ascii_digit()) && word.contains('.'))
        .map(|word| word.trim_end_matches(',').to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_version_line_gives_its_number() {
        assert_eq!(
            version_in("Google Chrome 131.0.6778.86 \n").as_deref(),
            Some("131.0.6778.86")
        );
        assert_eq!(
            version_in("Chromium 130.0.6723.116 built on Debian 12.8").as_deref(),
            Some("130.0.6723.116")
        );
        assert_eq!(
            version_in("Brave Browser 131.1.73.89").as_deref(),
            Some("131.1.73.89")
        );
        assert_eq!(version_in("no version here"), None);
    }

    #[test]
    fn a_browser_named_by_path_is_called_by_its_file() {
        assert_eq!(name_of(Path::new("/opt/chrome/chrome")), "chrome");
    }
}
