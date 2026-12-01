use std::path::Path;

use crate::providers::provider;

use super::resolver::expand_home;

/// The env var a provider reads to find its config directory (e.g. `CLAUDE_CONFIG_DIR`).
pub fn config_env_var(key: &str) -> Option<&'static str> {
    provider(key).map(|p| p.config_env_var())
}

/// Whether a config directory looks logged in for a provider (delegates to the provider's own
/// credential check). `config_dir` may use `~`; it is expanded against the home dir.
pub fn is_logged_in(provider_key: &str, config_dir: &str) -> bool {
    let Some(provider) = provider(provider_key) else {
        return false;
    };
    let home = dirs::home_dir()
        .unwrap_or_default()
        .to_string_lossy()
        .into_owned();

    provider.is_logged_in(Path::new(&expand_home(config_dir, &home)))
}

/// How long a provider's own sign-in check may take before it is given up, and the credential file
/// taken at its word.
const CHECK_LIMIT: std::time::Duration = std::time::Duration::from_secs(15);

/// Whether a config directory's login works, as the provider itself says: its credential file
/// first (no file, no login), then its own check (`Provider::sign_in_check_args`), which knows a
/// login that has expired and can no longer be refreshed. When that check cannot be run (the agent
/// is not installed, it hangs), the file is taken at its word.
pub async fn check_logged_in(provider_key: &str, config_dir: &str) -> bool {
    let Some(provider) = provider(provider_key) else {
        return false;
    };
    let home = dirs::home_dir()
        .unwrap_or_default()
        .to_string_lossy()
        .into_owned();
    let dir = expand_home(config_dir, &home);
    if !provider.is_logged_in(Path::new(&dir)) {
        return false;
    }
    let Some(args) = provider.sign_in_check_args() else {
        return true;
    };
    run_check(provider.command(), &args, provider.config_env_var(), &dir)
        .await
        .unwrap_or(true)
}

/// Runs a sign-in check with the config dir set: `Some(signed in)` by its exit status, `None` when
/// it could not be run or did not answer in time.
async fn run_check(program: &str, args: &[&str], env_var: &str, dir: &str) -> Option<bool> {
    let mut command = tokio::process::Command::new(program);
    command
        .args(args)
        .env_clear()
        .envs(crate::system::child_env())
        .env(env_var, dir)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .kill_on_drop(true);
    let status = tokio::time::timeout(CHECK_LIMIT, command.status())
        .await
        .ok()?
        .ok()?;
    Some(status.success())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maps_known_providers_to_env_vars() {
        assert_eq!(config_env_var("claude"), Some("CLAUDE_CONFIG_DIR"));
        assert_eq!(config_env_var("codex"), Some("CODEX_HOME"));
        assert_eq!(config_env_var("unknown"), None);
    }

    #[test]
    fn expands_and_checks_a_logged_in_directory() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().to_str().unwrap();

        assert!(!is_logged_in("claude", path));
        std::fs::write(
            dir.path().join(".claude.json"),
            r#"{ "oauthAccount": { "emailAddress": "a@b.co" } }"#,
        )
        .unwrap();
        assert!(is_logged_in("claude", path));
        // Unknown providers are never "logged in".
        assert!(!is_logged_in("nope", path));
    }

    #[tokio::test]
    async fn the_providers_own_check_has_the_last_word() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().to_str().unwrap();

        // Signed in, as the provider says, with the folder handed to it.
        let check = format!("[ \"$CHECK_DIR\" = '{path}' ]");
        assert_eq!(
            run_check("/bin/sh", &["-c", &check], "CHECK_DIR", path).await,
            Some(true)
        );
        // A login that expired past refreshing: the check fails though the file is there.
        assert_eq!(
            run_check("/bin/sh", &["-c", "exit 1"], "CHECK_DIR", path).await,
            Some(false)
        );
        // No agent to ask: nothing is known, and the file is taken at its word.
        assert_eq!(
            run_check("/nonexistent/agent", &[], "CHECK_DIR", path).await,
            None
        );
        // No file, no login, without asking anyone.
        assert!(!check_logged_in("claude", path).await);
    }
}
