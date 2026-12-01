use std::collections::HashMap;

use serde::{Deserialize, Serialize};

/// One provider's isolation config within an account profile: the env vars and/or config
/// directory that give this account its own logged-in session.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct ProviderConfig {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub env: Option<HashMap<String, String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub config_dir: Option<String>,
}

/// A named account profile stored under `~/.soromi/accounts/<name>/`. Workspaces reference it
/// by name; secrets never enter the committable `soromi.space.json`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct AccountProfile {
    pub name: String,
    pub providers: HashMap<String, ProviderConfig>,
}

/// How signing an account's agent in is going (`StartSignIn`), as every viewport is told it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(
    tag = "state",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase"
)]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub enum SignInStep {
    /// The agent's sign-in command is starting.
    Starting,
    /// Open `url` and sign in there. `code`: a one-time code to enter on that page. `paste`: the
    /// page ends by showing a code, to be sent back with `SignInCode`. `opened`: the agent opened
    /// this computer's browser on its own page already, and finishes by itself once signed in
    /// there.
    Open {
        url: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        code: Option<String>,
        paste: bool,
        opened: bool,
    },
    /// The code was sent back; the agent is checking it.
    Checking,
    /// Signed in.
    Done,
    /// It ended without signing in, for the reason given.
    Failed { message: String },
    /// Stopped before it finished.
    Cancelled,
}
