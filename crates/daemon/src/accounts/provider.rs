use std::path::PathBuf;

use crate::providers::{Provider, provider};

use super::resolver::expand_home;

/// The env var a provider reads to find its config directory (e.g. `CLAUDE_CONFIG_DIR`).
pub fn config_env_var(key: &str) -> Option<&'static str> {
    provider(key).map(|p| p.config_env_var())
}

/// A login as an account names it: its config dir, or empty for the agent's own default (the
/// computer user's, which the `personal` account runs under). That one is run with no config dir
/// set, since an agent may keep it elsewhere than in its default dir.
pub struct LoginDir {
    /// Where its credential file is.
    pub credentials: PathBuf,
    /// The config dir to run the agent with; `None` leaves it to the agent.
    pub bound: Option<String>,
}

pub fn login_dir(provider: &dyn Provider, config_dir: &str) -> LoginDir {
    let home = dirs::home_dir().unwrap_or_default();
    if !config_dir.trim().is_empty() {
        let dir = expand_home(config_dir, &home.to_string_lossy());
        return LoginDir {
            credentials: PathBuf::from(&dir),
            bound: Some(dir),
        };
    }
    let var = provider.config_env_var();
    let set = crate::system::child_env()
        .into_iter()
        .find(|(key, value)| key == var && !value.is_empty());
    LoginDir {
        credentials: match set {
            Some((_, dir)) => PathBuf::from(dir),
            None => home.join(provider.default_credential_dir()),
        },
        bound: None,
    }
}

/// Whether a config directory looks logged in for a provider (delegates to the provider's own
/// credential check). `config_dir` may use `~`, and is empty for the agent's own default.
pub fn is_logged_in(provider_key: &str, config_dir: &str) -> bool {
    provider(provider_key)
        .is_some_and(|provider| provider.is_logged_in(&login_dir(provider, config_dir).credentials))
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
    let login = login_dir(provider, config_dir);
    if !provider.is_logged_in(&login.credentials) {
        return false;
    }
    let Some(args) = provider.sign_in_check_args() else {
        return true;
    };
    run_check(
        provider.command(),
        &args,
        login.bound.map(|dir| (provider.config_env_var(), dir)),
    )
    .await
    .unwrap_or(true)
}

/// Runs a sign-in check with the config dir set: `Some(signed in)` by its exit status, `None` when
/// it could not be run or did not answer in time.
async fn run_check(program: &str, args: &[&str], bound: Option<(&str, String)>) -> Option<bool> {
    let mut command = tokio::process::Command::new(program);
    command
        .args(args)
        .env_clear()
        .envs(crate::system::child_env())
        .envs(bound)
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
            run_check(
                "/bin/sh",
                &["-c", &check],
                Some(("CHECK_DIR", path.to_string()))
            )
            .await,
            Some(true)
        );
        // A login that expired past refreshing: the check fails though the file is there.
        assert_eq!(
            run_check("/bin/sh", &["-c", "exit 1"], None).await,
            Some(false)
        );
        // No agent to ask: nothing is known, and the file is taken at its word.
        assert_eq!(run_check("/nonexistent/agent", &[], None).await, None);
        // No file, no login, without asking anyone.
        assert!(!check_logged_in("claude", path).await);
    }

    #[test]
    fn a_login_is_its_config_dir_or_the_agents_own_default() {
        let claude = provider("claude").unwrap();
        let home = dirs::home_dir().unwrap();
        let named = login_dir(claude, "~/.claude-work");
        assert_eq!(named.credentials, home.join(".claude-work"));
        assert_eq!(named.bound.as_deref(), home.join(".claude-work").to_str());
        // Its own default is left to it, and kept beside its config dir.
        let own = login_dir(claude, " ");
        assert_eq!(own.bound, None);
        if std::env::var("CLAUDE_CONFIG_DIR").is_err() {
            assert_eq!(own.credentials, home.join(""));
        }
        if std::env::var("CODEX_HOME").is_err() {
            let codex = login_dir(provider("codex").unwrap(), "");
            assert_eq!(codex.credentials, home.join(".codex"));
        }
    }

    /// How this computer's own default logins stand, as each agent says. Run by hand with
    /// `--ignored --nocapture`.
    #[tokio::test]
    #[ignore]
    async fn this_computers_own_logins() {
        for agent in ["claude", "codex", "grok"] {
            let found = is_logged_in(agent, "");
            println!(
                "{agent}: file {found}, agent {}",
                check_logged_in(agent, "").await
            );
        }
    }
}
