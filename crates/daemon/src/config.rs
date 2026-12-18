use std::collections::BTreeMap;
use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use soromi_protocol::{IntegrationSpec, RemoteConfig, RemoteDefaults};

use crate::home::soromi_home;

/// Port the daemon's WebSocket server listens on. `SOROMI_PORT` overrides the default.
pub const DAEMON_PORT: u16 = 8317;

pub fn port() -> u16 {
    std::env::var("SOROMI_PORT")
        .ok()
        .and_then(|value| value.parse().ok())
        .unwrap_or(DAEMON_PORT)
}

/// Port paired devices connect to directly when they share a network with this computer.
/// `SOROMI_DIRECT_PORT` overrides the default. A fixed port lets a phone that was told this
/// computer's address find it there again after the daemon restarts.
pub const DIRECT_PORT: u16 = 8318;

pub fn direct_port() -> u16 {
    std::env::var("SOROMI_DIRECT_PORT")
        .ok()
        .and_then(|value| value.parse().ok())
        .unwrap_or(DIRECT_PORT)
}

/// The relay to dial when a config value / env var is unset (Soromi's hosted relay).
const DEFAULT_RELAY_URL: &str = "wss://relay-worker.soromi.dev";
/// The relay access key when unset: the one Soromi's hosted relay is run with. It ships in every
/// build, so it is not a secret and keeps nobody out of that relay; self-hosters set their own (on
/// the relay and here) so only their daemons can open rooms.
const DEFAULT_ACCESS_KEY: &str = "soromi";

/// The persisted remote overrides in `~/.soromi/config.json`. Empty fields mean "not overridden".
#[derive(Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StoredConfig {
    #[serde(default)]
    relay_url: String,
    #[serde(default)]
    access_key: String,
    /// Whether paired devices may connect directly on a shared network. Absent means on.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    direct: Option<bool>,
    /// Whether the Browser tab is on. Absent means off: it needs a Chromium-based browser, which
    /// the settings say whether this computer has.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    browser: Option<bool>,
    /// The browser it uses, by its executable; empty for the first one found.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    browser_path: String,
    /// The message a review session opens with, as the person wrote it; empty for Soromi's own.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    review_template: String,
    /// Integrations an earlier build kept aside here by name under `<agent>/<account>`, until they
    /// are moved to their own file.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    parked_integrations: BTreeMap<String, BTreeMap<String, IntegrationSpec>>,
}

fn config_path() -> PathBuf {
    soromi_home().join("config.json")
}

fn load_config() -> StoredConfig {
    std::fs::read_to_string(config_path())
        .ok()
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .unwrap_or_default()
}

/// Resolves a value: the config-file override (if non-empty), then the env var, then the default.
fn resolve(stored: &str, env: &str, default: &str) -> String {
    if !stored.trim().is_empty() {
        return stored.trim().to_string();
    }
    std::env::var(env)
        .ok()
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| default.to_string())
}

/// The relay to dial for devices. Config file (`relayUrl`) > `SOROMI_RELAY_URL` > default.
pub fn relay_url() -> String {
    relay_address(&resolve(
        &load_config().relay_url,
        "SOROMI_RELAY_URL",
        DEFAULT_RELAY_URL,
    ))
}

/// A relay as it is dialed and put in pairing codes, which a phone only takes as a `wss://` (or
/// `ws://`) address. One typed as a bare host (`relay.example.com`) is taken as `wss://`, and a web
/// address as the WebSocket one on the same host (`https://` as `wss://`); a trailing slash goes.
/// Empty stays empty: not set.
pub fn relay_address(raw: &str) -> String {
    let value = raw.trim().trim_end_matches('/');
    if value.is_empty() || value.starts_with("wss://") || value.starts_with("ws://") {
        return value.to_string();
    }
    if let Some(host) = value.strip_prefix("https://") {
        return format!("wss://{host}");
    }
    if let Some(host) = value.strip_prefix("http://") {
        return format!("ws://{host}");
    }
    if value.contains("://") {
        // Another kind of address altogether: kept as typed, for the settings screen to show.
        return value.to_string();
    }
    format!("wss://{value}")
}

/// The relay access key the daemon presents to create a room. Config file (`accessKey`) >
/// `SOROMI_RELAY_ACCESS_KEY` > default (`soromi`).
pub fn access_key() -> String {
    resolve(
        &load_config().access_key,
        "SOROMI_RELAY_ACCESS_KEY",
        DEFAULT_ACCESS_KEY,
    )
}

/// Whether paired devices may connect straight to this computer on a network they share with it.
/// On unless turned off: config file (`direct`) > `SOROMI_DIRECT` (`0`, `off` or `false`) > on.
pub fn direct_enabled() -> bool {
    if let Some(direct) = load_config().direct {
        return direct;
    }
    !matches!(
        std::env::var("SOROMI_DIRECT").as_deref().map(str::trim),
        Ok("0" | "off" | "false")
    )
}

/// The resolved remote config: what pairing actually uses.
pub fn remote_config() -> RemoteConfig {
    RemoteConfig {
        relay_url: relay_url(),
        access_key: access_key(),
        direct: direct_enabled(),
    }
}

/// What the relay settings fall back to when the config file does not override them: the
/// environment, or else the built-in values.
pub fn remote_defaults() -> RemoteDefaults {
    RemoteDefaults {
        relay_url: relay_address(&resolve("", "SOROMI_RELAY_URL", DEFAULT_RELAY_URL)),
        access_key: resolve("", "SOROMI_RELAY_ACCESS_KEY", DEFAULT_ACCESS_KEY),
    }
}

/// The remote settings as the user set them, for the settings screen: a relay setting that was
/// never overridden is empty, so the screen can show it as the default it is.
pub fn remote_overrides() -> RemoteConfig {
    let stored = load_config();
    let defaults = remote_defaults();

    RemoteConfig {
        relay_url: override_of(&relay_address(&stored.relay_url), &defaults.relay_url),
        access_key: override_of(&stored.access_key, &defaults.access_key),
        direct: direct_enabled(),
    }
}

/// A setting as an override: empty when it only repeats what it would fall back to anyway. Keeping
/// such a value would pin today's default, and leave the user on it after the default moves.
fn override_of(value: &str, fallback: &str) -> String {
    let value = value.trim();
    if value == fallback {
        String::new()
    } else {
        value.to_string()
    }
}

/// Persists the remote overrides to `~/.soromi/config.json`. Empty fields clear an override, and so
/// does a field that only repeats the default. Returns the resolved config after the change.
pub fn set_remote_config(config: &RemoteConfig) -> std::io::Result<RemoteConfig> {
    let defaults = remote_defaults();
    // What else the file holds (the Browser tab's settings) stays as it is.
    let stored = StoredConfig {
        relay_url: override_of(&relay_address(&config.relay_url), &defaults.relay_url),
        access_key: override_of(&config.access_key, &defaults.access_key),
        direct: Some(config.direct),
        ..load_config()
    };
    save_config(&stored)?;

    Ok(remote_config())
}

fn save_config(stored: &StoredConfig) -> std::io::Result<()> {
    let json = serde_json::to_string_pretty(stored)?;
    std::fs::create_dir_all(soromi_home())?;
    std::fs::write(config_path(), format!("{json}\n"))
}

/// Whether the Browser tab is on: off until turned on (config file `browser`).
pub fn browser_enabled() -> bool {
    load_config().browser.unwrap_or(false)
}

/// The browser the Browser tab was set to use, if one was picked.
pub fn browser_path() -> Option<String> {
    Some(load_config().browser_path).filter(|path| !path.trim().is_empty())
}

/// Turns the Browser tab on or off, and picks its browser (`None` keeps the one picked).
pub fn set_browser(enabled: bool, path: Option<&str>) -> std::io::Result<()> {
    let stored = load_config();
    let browser_path = path
        .map(str::to_string)
        .unwrap_or(stored.browser_path.clone());
    save_config(&StoredConfig {
        browser: Some(enabled),
        browser_path,
        ..stored
    })
}

/// The message a review session opens with, if the person wrote their own (config file
/// `reviewTemplate`); `None` for Soromi's own.
pub fn review_template() -> Option<String> {
    Some(load_config().review_template).filter(|template| !template.trim().is_empty())
}

/// Sets the message a review session opens with; blank goes back to Soromi's own.
pub fn set_review_template(template: &str) -> std::io::Result<()> {
    let stored = load_config();
    save_config(&StoredConfig {
        review_template: template.trim().to_string(),
        ..stored
    })
}

/// The integrations an earlier build kept aside (off) here for an agent and account, by name; they
/// are kept in their own file now.
pub fn parked_integrations(key: &str) -> BTreeMap<String, IntegrationSpec> {
    load_config()
        .parked_integrations
        .remove(key)
        .unwrap_or_default()
}

#[cfg(test)]
/// Keeps an integration aside under its agent and account.
pub fn park_integration(key: &str, name: &str, spec: &IntegrationSpec) -> std::io::Result<()> {
    let mut stored = load_config();
    stored
        .parked_integrations
        .entry(key.to_string())
        .or_default()
        .insert(name.to_string(), spec.clone());
    save_config(&stored)
}

/// Takes an integration out of the ones kept aside, giving it back; `None` when it was not there.
pub fn unpark_integration(key: &str, name: &str) -> std::io::Result<Option<IntegrationSpec>> {
    let mut stored = load_config();
    let Some(parked) = stored.parked_integrations.get_mut(key) else {
        return Ok(None);
    };
    let taken = parked.remove(name);
    if parked.is_empty() {
        stored.parked_integrations.remove(key);
    }
    if taken.is_some() {
        save_config(&stored)?;
    }
    Ok(taken)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[serial_test::serial]
    fn integrations_kept_aside_come_back_as_they_were() {
        let home = tempfile::tempdir().unwrap();
        crate::home::set_soromi_home(Some(home.path().to_path_buf()));

        let spec = IntegrationSpec {
            transport: soromi_protocol::IntegrationTransport::Http,
            url: Some("https://mcp.linear.app/mcp".into()),
            ..Default::default()
        };
        assert!(parked_integrations("claude/bookr").is_empty());
        park_integration("claude/bookr", "linear", &spec).unwrap();
        set_review_template("keep me").unwrap();
        assert_eq!(
            parked_integrations("claude/bookr").get("linear"),
            Some(&spec)
        );
        assert!(parked_integrations("codex/bookr").is_empty());

        assert_eq!(
            unpark_integration("claude/bookr", "linear").unwrap(),
            Some(spec)
        );
        assert_eq!(unpark_integration("claude/bookr", "linear").unwrap(), None);
        assert!(parked_integrations("claude/bookr").is_empty());
        assert_eq!(review_template().as_deref(), Some("keep me"));
        // Nothing kept aside leaves nothing behind in the file.
        let raw = std::fs::read_to_string(config_path()).unwrap();
        assert!(!raw.contains("parkedIntegrations"), "{raw}");
    }

    #[test]
    #[serial_test::serial]
    fn the_browser_setting_and_the_remote_ones_keep_each_other() {
        let home = tempfile::tempdir().unwrap();
        crate::home::set_soromi_home(Some(home.path().to_path_buf()));

        // Off until turned on.
        assert!(!browser_enabled());
        set_browser(true, Some("/opt/chrome/chrome")).unwrap();
        set_remote_config(&RemoteConfig {
            relay_url: "wss://mine.example".into(),
            access_key: "key".into(),
            direct: false,
        })
        .unwrap();
        assert!(browser_enabled());
        assert_eq!(browser_path().as_deref(), Some("/opt/chrome/chrome"));

        // Turned off, the browser picked stays picked, and the relay stays.
        set_browser(false, None).unwrap();
        assert!(!browser_enabled());
        assert_eq!(browser_path().as_deref(), Some("/opt/chrome/chrome"));
        assert_eq!(relay_url(), "wss://mine.example");

        crate::home::set_soromi_home(None);
    }

    #[test]
    fn a_setting_that_repeats_its_default_is_not_an_override() {
        assert_eq!(
            override_of(
                "wss://relay-worker.soromi.dev",
                "wss://relay-worker.soromi.dev"
            ),
            ""
        );
        assert_eq!(
            override_of(" wss://mine.example ", "wss://relay-worker.soromi.dev"),
            "wss://mine.example"
        );
        assert_eq!(override_of("", "soromi"), "");
    }

    #[test]
    fn a_relay_typed_without_its_scheme_is_taken_as_a_secure_websocket() {
        assert_eq!(
            relay_address("relay-worker.soromi.dev"),
            "wss://relay-worker.soromi.dev"
        );
        assert_eq!(
            relay_address(" https://relay.example.com/ "),
            "wss://relay.example.com"
        );
        assert_eq!(relay_address("http://10.0.0.2:8787"), "ws://10.0.0.2:8787");
        assert_eq!(relay_address("ws://localhost:8787/"), "ws://localhost:8787");
        assert_eq!(
            relay_address("wss://relay.example.com"),
            "wss://relay.example.com"
        );
        assert_eq!(
            relay_address("ftp://relay.example.com"),
            "ftp://relay.example.com"
        );
        assert_eq!(relay_address("  "), "");
        // Typed as a bare host, the default is no override of it.
        assert_eq!(
            override_of(&relay_address("relay-worker.soromi.dev"), DEFAULT_RELAY_URL),
            ""
        );
    }

    #[test]
    fn resolve_prefers_stored_then_falls_back_to_default() {
        // A non-existent env var isolates the stored-vs-default paths from the real environment.
        assert_eq!(
            resolve("wss://host", "SOROMI_NONEXISTENT_TEST_VAR", "def"),
            "wss://host"
        );
        assert_eq!(resolve("", "SOROMI_NONEXISTENT_TEST_VAR", "def"), "def");
        // A blank (whitespace) override is treated as unset.
        assert_eq!(resolve("   ", "SOROMI_NONEXISTENT_TEST_VAR", "def"), "def");
    }
}
