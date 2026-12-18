use serde::{Deserialize, Serialize};
use soromi_protocol::{AgentAccount, PermissionMode, SessionMode};

/// One tab within a workspace: a stable id plus the agent it runs. Its account is resolved
/// from the workspace's `accounts` bindings by matching the agent.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SessionSpec {
    pub id: String,
    pub agent: String,
    /// The account this tab runs under, when it is not the workspace's first for its agent: a
    /// workspace can bind more than one account to an agent, and each tab picks among them.
    /// Absent, the tab follows the workspace's first.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub account: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    /// The agent's own conversation id (captured from its session-start hook), used to resume
    /// this tab's conversation on restore (`--resume <id>`). Absent until the agent reports it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub resume_id: Option<String>,
    /// How the tab is presented and driven: real terminal (default) or headless chat. Persisted so a
    /// restore reopens it in the same mode. Omitted from disk when terminal (backward-compatible).
    #[serde(default, skip_serializing_if = "SessionMode::is_terminal")]
    pub mode: SessionMode,
    /// How the headless chat handles tool permissions (the composer's dropdown). Persisted so a
    /// restore keeps the user's choice. Omitted from disk when the default (ask).
    #[serde(default, skip_serializing_if = "PermissionMode::is_default")]
    pub permission_mode: PermissionMode,
    /// The model alias the chat runs (`--model`; the composer's model dropdown). `None` = the
    /// provider default. Persisted so a restore keeps the choice.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model: Option<String>,
    /// The reasoning effort level (`--effort`), for models that support it. `None` = the model's
    /// default. Persisted with the model.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub effort: Option<String>,
    /// When it was pinned to the top of its workspace's list (Unix seconds). Absent when it isn't.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pinned: Option<u32>,
}

/// The committable descriptor at the root of a work folder (`soromi.space.json`). References
/// account profiles by name only; zero secrets live here.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Workspace {
    pub name: String,
    pub folders: Vec<String>,
    /// Which account each agent runs under, one entry per agent.
    pub accounts: Vec<AgentAccount>,
    /// Instructions appended to the agent's system prompt for this workspace's sessions.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub instructions: Option<String>,
    /// Its color, as `#rrggbb` (see `normalize_color`). Absent when none was chosen.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
}

/// A persisted space under `~/.soromi/spaces.json`: the committable config plus its absolute
/// root and its live tab list. `agent`/`account` are legacy single-session fields kept only so
/// pre-tabs files still load; they are migrated into `accounts`/`sessions` and never written.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PersistedSpace {
    pub name: String,
    pub folders: Vec<String>,
    pub root: String,
    #[serde(default)]
    pub accounts: Vec<AgentAccount>,
    #[serde(default)]
    pub sessions: Vec<SessionSpec>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub instructions: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub agent: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub account: Option<String>,
}

/// A workspace color as it is kept: `#rrggbb`, lower-case, with or without the `#` as typed.
/// `None` for a blank one (no color); an error for anything else.
pub fn normalize_color(raw: &str) -> anyhow::Result<Option<String>> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Ok(None);
    }
    let hex = trimmed.strip_prefix('#').unwrap_or(trimmed);
    if hex.len() == 6 && hex.bytes().all(|b| b.is_ascii_hexdigit()) {
        Ok(Some(format!("#{}", hex.to_ascii_lowercase())))
    } else {
        anyhow::bail!("a color is written as #rrggbb, not \"{trimmed}\"")
    }
}

#[cfg(test)]
mod tests {
    use super::normalize_color;

    #[test]
    fn a_color_is_kept_as_six_lower_case_hex_digits() {
        assert_eq!(
            normalize_color("#3ECF8E").unwrap().as_deref(),
            Some("#3ecf8e")
        );
        assert_eq!(
            normalize_color(" 6b93d6 ").unwrap().as_deref(),
            Some("#6b93d6")
        );
        assert_eq!(normalize_color("").unwrap(), None);
        assert_eq!(normalize_color("   ").unwrap(), None);
        assert!(normalize_color("#fff").is_err());
        assert!(normalize_color("green").is_err());
        assert!(normalize_color("#3ecf8e00").is_err());
    }
}
