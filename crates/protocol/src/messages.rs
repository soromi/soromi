use std::collections::{BTreeMap, HashMap};

use serde::{Deserialize, Serialize};

use crate::account::AccountProfile;
use crate::status::{KeepAwakeMode, Status};

/// A directory entry kind on the wire (`"file"` or `"dir"`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "lowercase")]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub enum EntryKind {
    File,
    Dir,
}

/// One directory entry (its `type` field maps to `kind`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct DirEntry {
    pub name: String,
    #[serde(rename = "type")]
    #[cfg_attr(feature = "ts", ts(rename = "type"))]
    pub kind: EntryKind,
    /// True when the entry is git-ignored (shown dimmed in the tree).
    pub ignored: bool,
}

/// One changed file in a workspace's git working tree (read-only source-control view). A file can be
/// changed in both the index and the worktree at once, so `index` and `worktree` are independent.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts", ts(rename_all = "camelCase"))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct GitChange {
    /// Path relative to the repo root, POSIX-separated (as git prints it).
    pub path: String,
    /// Staged (index) status letter — "M" "A" "D" "R" "C" "T" — or "" when not staged.
    pub index: String,
    /// Unstaged (worktree) status letter — "M" "D" "T" "?" (untracked) — or "" when clean there.
    pub worktree: String,
    /// The source path for a rename/copy, when applicable.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub orig_path: Option<String>,
}

/// A workspace's git working-tree status (read-only). `is_repo` is false when the root isn't a git
/// repository, so the panel can show an empty state instead of an error.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts", ts(rename_all = "camelCase"))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct GitStatusInfo {
    pub is_repo: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub branch: Option<String>,
    pub ahead: u32,
    pub behind: u32,
    pub changes: Vec<GitChange>,
}

/// Where a pull request stands with its reviewers.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "kebab-case")]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub enum ReviewDecision {
    Approved,
    ChangesRequested,
    ReviewRequired,
    None,
}

/// How a pull request's checks are doing: all passed, one failed, some still going, or none.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "kebab-case")]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub enum CheckState {
    Passing,
    Failing,
    Pending,
    None,
}

/// Whether a pull request can merge as it stands.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "kebab-case")]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub enum MergeState {
    Mergeable,
    Conflicting,
    Unknown,
}

/// How an agent reaches an MCP server: a remote one over streamable HTTP (or the older SSE), or a
/// command it runs itself and talks to over its stdio.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "snake_case")]
#[cfg_attr(feature = "ts", ts(rename_all = "snake_case"))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub enum IntegrationTransport {
    #[default]
    Http,
    Sse,
    Stdio,
}

/// How an integration stands, as its agent's own CLI reports it: reachable, waiting on a sign-in,
/// not starting, or not asked (off, or the agent does not say).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "snake_case")]
#[cfg_attr(feature = "ts", ts(rename_all = "snake_case"))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub enum IntegrationStatus {
    Connected,
    NeedsLogin,
    Failed,
    #[default]
    Unknown,
}

/// The client an agent signs in to a server as, for one that takes no client it does not know: its
/// id there, and the port the sign-in comes back to, registered with it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Default)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts", ts(rename_all = "camelCase"))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct IntegrationClient {
    pub client_id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub callback_port: Option<u16>,
}

/// An MCP server as Soromi writes it into an agent's own config: one shape for every agent, each
/// agent's adapter spelling it its own way. A remote server has `url` and any `headers` (a token
/// goes in `Authorization`); a local one has `command`, `args` and `env`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Default)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts", ts(rename_all = "camelCase"))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct IntegrationSpec {
    pub transport: IntegrationTransport,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub url: Option<String>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub headers: BTreeMap<String, String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub command: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub args: Vec<String>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub env: BTreeMap<String, String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub client: Option<IntegrationClient>,
}

/// Where an agent has an integration from, so who may change it: the account's own list (changed
/// here), one project's, the person's claude.ai connectors, or a plugin.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "snake_case")]
#[cfg_attr(feature = "ts", ts(rename_all = "snake_case"))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub enum IntegrationScope {
    #[default]
    Account,
    Project,
    Connector,
    Plugin,
}

/// A piece of an integration as it is shown: `hidden` when some of it is a secret and was masked.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Default)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts", ts(rename_all = "camelCase"))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct ShownValue {
    pub value: String,
    pub hidden: bool,
}

/// One of an agent's MCP servers for an account, as Settings › Integrations lists it. Its secrets
/// stay in the agent's file: addresses and arguments come masked, headers and variables by name.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Default)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts", ts(rename_all = "camelCase"))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct Integration {
    /// Tells it from the others listed: two scopes may each have one of a name.
    pub id: String,
    pub name: String,
    pub scope: IntegrationScope,
    /// The file it is in, or what provides it.
    pub source: String,
    /// The project folder it is for, when it is a project's.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub project: Option<String>,
    pub transport: IntegrationTransport,
    pub enabled: bool,
    pub status: IntegrationStatus,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub url: Option<ShownValue>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub command: Option<String>,
    pub args: Vec<ShownValue>,
    /// The names of its headers, and of its command's variables.
    pub headers: Vec<String>,
    pub env: Vec<String>,
    /// The names of its other settings in the agent's file, kept as they are by an edit.
    pub extras: Vec<String>,
    /// The projects it is turned off in, though on for the account.
    pub off_in: Vec<String>,
    /// Stands for the entry as it is in the file: an edit of an older one is refused.
    pub revision: String,
    /// The tools it offers, once a session of the agent has connected to it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub tools: Option<Vec<String>>,
    /// The agent's words when it cannot be reached.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub error: Option<String>,
}

/// Something an integration needs on the machine (a command-line tool, a runtime): whether it is
/// there, and the ways to put it there on this system.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Default)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts", ts(rename_all = "camelCase"))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct Requirement {
    pub id: String,
    pub name: String,
    /// What it is, in a line.
    pub about: String,
    /// The program looked for.
    pub program: String,
    /// Whether there is any of it to have on this system.
    pub applies: bool,
    /// What an agent is told to run: the program's name, or where it is when it is not on the
    /// path. Absent when it is not there.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub command: Option<String>,
    /// Where it is, for showing.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub path: Option<String>,
    /// The ways to install it here, the one to offer first at the front.
    pub installs: Vec<RequirementInstall>,
    /// It has a login of its own.
    pub signs_in: bool,
    /// Whether it is signed in, once it has said.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub signed_in: Option<bool>,
    /// Where its maker says how to install it.
    pub docs: String,
    /// What is going on with it now.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub step: Option<RequirementStep>,
}

/// A way to install a requirement: a command the daemon runs, exactly as shown, or a page to do it
/// from.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Default)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts", ts(rename_all = "camelCase"))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct RequirementInstall {
    pub id: String,
    pub label: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub command: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub page: Option<String>,
    /// What it goes through that is not there.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub missing: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "kebab-case")]
#[cfg_attr(feature = "ts", ts(rename_all = "kebab-case"))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub enum RequirementAction {
    Install,
    SignIn,
}

/// How installing a requirement, or signing it in, is going.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(tag = "state", rename_all = "kebab-case")]
#[cfg_attr(feature = "ts", ts(tag = "state", rename_all = "kebab-case"))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub enum RequirementStep {
    /// Under way; `line` is the last thing it printed.
    Running {
        action: RequirementAction,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        line: Option<String>,
    },
    /// A sign-in waits on the person: the page to open, and the code it should show there.
    Page {
        url: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        code: Option<String>,
    },
    Done {
        action: RequirementAction,
    },
    Failed {
        action: RequirementAction,
        message: String,
    },
    Cancelled,
}

/// One argument after an edit: one of those it has now, by its place (so a masked one is kept
/// without being sent), or a new one.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Default)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts", ts(rename_all = "camelCase"))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct IntegrationArgEdit {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub keep: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub value: Option<String>,
}

/// One header or variable after an edit; without a `value`, the one it has now is kept.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Default)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts", ts(rename_all = "camelCase"))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct IntegrationValueEdit {
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub value: Option<String>,
}

/// What to change of an integration; anything absent is left as it is. A list is the whole of it
/// as it should be, so what it leaves out is removed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Default)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts", ts(rename_all = "camelCase"))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct IntegrationEdit {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub url: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub command: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub args: Option<Vec<IntegrationArgEdit>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub headers: Option<Vec<IntegrationValueEdit>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub env: Option<Vec<IntegrationValueEdit>>,
}

/// An open pull request as a list shows it, from the GitHub CLI signed in as the person.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts", ts(rename_all = "camelCase"))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct PullRequestSummary {
    pub number: u32,
    pub title: String,
    pub url: String,
    /// Who opened it, by login.
    pub author: String,
    /// The branch it merges into, and the one it comes from.
    pub base: String,
    pub head: String,
    pub additions: u32,
    pub deletions: u32,
    pub changed_files: u32,
    pub draft: bool,
    /// When it last changed, in Unix seconds.
    pub updated_at: u32,
    pub review: ReviewDecision,
    pub checks: CheckState,
    pub merge: MergeState,
    /// A review of it was asked of the person and is still due.
    pub review_requested: bool,
    /// The person opened it.
    pub mine: bool,
    /// A ticket its branch or title names (`BKR-118`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub ticket: Option<String>,
}

/// What a remark on a pull request is: a comment, or a review and its verdict (`reviewed`: one
/// that only commented).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "kebab-case")]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub enum PullCommentKind {
    Comment,
    Approved,
    ChangesRequested,
    Reviewed,
}

/// A remark on a pull request: in its conversation, as a review, or on a line of a file.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts", ts(rename_all = "camelCase"))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct PullRequestComment {
    pub author: String,
    pub body: String,
    /// When it was made, in Unix seconds.
    pub created_at: u32,
    pub kind: PullCommentKind,
    /// The file it is on, for a note on a line.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub path: Option<String>,
}

/// A pull request in full: its summary, its description (markdown) and its remarks, oldest first.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts", ts(rename_all = "camelCase"))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct PullRequestDetail {
    pub summary: PullRequestSummary,
    pub body: String,
    pub comments: Vec<PullRequestComment>,
}

/// A selectable model in the composer's picker. `value` is the launch id/alias the daemon passes for
/// this provider (`None` = the provider's own default); `effort` marks models that accept a
/// reasoning-effort level; `context_limit` sizes the "context filling up" meter. The provider owns
/// this list — the GUI holds no model names.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts", ts(rename_all = "camelCase"))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct ModelOption {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub value: Option<String>,
    pub label: String,
    pub description: String,
    pub effort: bool,
    pub context_limit: u32,
}

/// One provider's model-picker data: its models plus its reasoning-effort ladder. Returned per
/// provider in the `ModelCatalog` message so the composer renders whatever the provider exposes.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts", ts(rename_all = "camelCase"))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct ProviderModels {
    pub models: Vec<ModelOption>,
    /// Effort levels low → highest; empty when the provider has no reasoning-effort control.
    pub effort_levels: Vec<String>,
    /// Display names for the effort tokens (the wire tokens don't always title-case cleanly).
    pub effort_labels: HashMap<String, String>,
    /// The effort the provider uses when none is set explicitly.
    pub default_effort: String,
    /// Whether a chat moved to another of the workspace's accounts for this provider takes its
    /// conversation along. When it doesn't, the chat starts a new one there.
    #[serde(default)]
    pub carries_conversation: bool,
    /// What last listed these models, e.g. `Claude Code 2.1.310`: the agent installed on the
    /// computer, asked with `RefreshModels`. Absent while the list is Soromi's own.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub listed_by: Option<String>,
    /// When the agent listed them, in Unix seconds. Absent while the list is Soromi's own.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub refreshed_at: Option<u32>,
}

/// An agent that could not say which models it offers when asked (`RefreshModels`): it keeps the
/// list it had.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct ModelsRefreshFailure {
    pub provider: String,
    pub message: String,
}

/// Whether a skill is a slash command or an agent skill.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "lowercase")]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub enum SkillKind {
    Command,
    Skill,
}

/// Where a skill is defined: the user's config dir or the workspace's project dir.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "lowercase")]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub enum SkillScope {
    User,
    Project,
}

/// An agent skill or slash command available to a session, invoked as `/name`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct Skill {
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub description: Option<String>,
    pub kind: SkillKind,
    pub scope: SkillScope,
}

/// A workspace's per-agent account binding: which account (by name) an `agent` runs under.
/// One entry per agent, so every session of that agent shares the same account.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct AgentAccount {
    /// The account profile name (e.g. `"work"`, `"personal"`).
    pub id: String,
    pub agent: String,
}

/// A sub-agent the agent spawned this turn (a Claude `Task` call). `name` is its task description;
/// `status` reuses the agent statuses (`thinking` = running, `done` = finished, `blocked` = errored).
/// `started_at` is the Unix-seconds timestamp it began, so viewers can show a live elapsed time.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct SubAgent {
    /// What a viewport asks for its log by (`WatchAgent`): the tool call that started it, or the
    /// id its provider gave it. Absent when neither is known.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub id: Option<String>,
    pub name: String,
    pub status: Status,
    pub started_at: Option<u32>,
}

/// A message waiting in a chat session's queue: typed while the agent was at work, it is sent as the
/// next turn once the running one ends, rather than steering it. `text` is its start, for showing
/// (the daemon keeps all of it); `files` how many attachments go with it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct QueuedTurn {
    pub id: String,
    pub text: String,
    /// `text` is only the start of a long message; `ChatQueuedText` asks for all of it.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    #[cfg_attr(feature = "ts", ts(as = "Option<bool>", optional))]
    pub cut: bool,
    #[serde(default, skip_serializing_if = "is_zero")]
    #[cfg_attr(feature = "ts", ts(as = "Option<u32>", optional))]
    pub files: u32,
}

fn is_zero(count: &u32) -> bool {
    *count == 0
}

/// A slash command ("action") the provider exposes for a session — Claude's `slash_commands` from
/// its `system/init` frame. `name` has no leading `/`; `description` is a one-line hint the daemon
/// resolves per provider (built-in map + custom `.claude/commands` frontmatter), absent when unknown.
/// Only providers that emit them populate this, so it doubles as the capability signal for the UI's
/// `/` menu.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct SlashCommand {
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub description: Option<String>,
}

/// One running terminal (tab) within a workspace. `account` is resolved from the workspace's
/// account bindings by matching `agent`.
/// How a session is presented: the real PTY terminal (default), or the headless chat driven over the
/// agent's stream-json interface. A session can switch between the two on desktop (same conversation).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
#[serde(rename_all = "lowercase")]
pub enum SessionMode {
    /// The real PTY / xterm terminal.
    #[default]
    Terminal,
    /// Headless chat: the agent runs over stream-json and renders as a conversation.
    Chat,
}

impl SessionMode {
    /// True for the default terminal mode, so it can be omitted from the wire (backward-compatible:
    /// an absent `mode` deserializes back to `Terminal`).
    pub fn is_terminal(&self) -> bool {
        matches!(self, SessionMode::Terminal)
    }
}

/// How the headless chat handles tool permissions. Serializes to Claude's `--permission-mode` values,
/// and is what the composer's permission dropdown chooses.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
#[serde(rename_all = "camelCase")]
pub enum PermissionMode {
    /// Ask before running tools that need approval (the control channel raises them).
    #[default]
    Default,
    /// Auto-accept file edits; still ask for the rest.
    AcceptEdits,
    /// Auto-approve everything (the old bypass behavior).
    BypassPermissions,
    /// Plan only — the agent proposes without executing.
    Plan,
}

impl PermissionMode {
    /// The `--permission-mode` value Claude expects.
    pub fn as_flag(&self) -> &'static str {
        match self {
            PermissionMode::Default => "default",
            PermissionMode::AcceptEdits => "acceptEdits",
            PermissionMode::BypassPermissions => "bypassPermissions",
            PermissionMode::Plan => "plan",
        }
    }

    /// True for the default (ask) mode, so it can be omitted from persisted specs / the wire.
    pub fn is_default(&self) -> bool {
        matches!(self, PermissionMode::Default)
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct SessionSummary {
    pub id: String,
    pub agent: String,
    pub account: String,
    pub status: Status,
    /// Terminal (default) or headless chat. Always serialized; `#[serde(default)]` lets older
    /// messages / persisted records without it deserialize back to `Terminal`.
    #[serde(default)]
    pub mode: SessionMode,
    /// The chat session's permission mode (drives the composer dropdown). Always serialized so the
    /// UI can show the current choice; defaults to ask.
    #[serde(default, rename = "permissionMode")]
    pub permission_mode: PermissionMode,
    /// The chat's model alias (`--model`) and reasoning effort (`--effort`), for the composer's model
    /// dropdown. Absent = the provider/model default.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub model: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub effort: Option<String>,
    /// A user-set tab name. Absent means the tab shows its `topic`, or else its account
    /// (auto-indexed on collision).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub title: Option<String>,
    /// What its conversation is about, for a tab with no `title` of its own: the name the
    /// conversation was given, or else the start of its first prompt. Absent until it has one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub topic: Option<String>,
    /// Sub-agents the agent spawned this turn (Claude `Task` calls), each with its live status.
    /// Kept for the turn (finished ones stay, marked `done`), cleared on the next user prompt.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    #[cfg_attr(feature = "ts", ts(as = "Option<Vec<SubAgent>>", optional))]
    pub subagents: Vec<SubAgent>,
    /// What the agent is currently working on — the latest in-progress tool call, e.g. "Editing
    /// config.ts". Absent when it isn't running a tool. Shown as the tab's live subtitle.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub activity: Option<String>,
    /// Approximate tokens the current conversation occupies in the model's context window (from the
    /// last turn's `usage`: prompt + cached). The viewport compares it to the model's limit to warn
    /// when the context is filling up. Absent until a turn reports usage.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub context_tokens: Option<u32>,
    /// A chat session's queued messages, oldest first: each is sent as a turn of its own when the
    /// one before it ends (`ChatQueue`).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    #[cfg_attr(feature = "ts", ts(as = "Option<Vec<QueuedTurn>>", optional))]
    pub queued: Vec<QueuedTurn>,
    /// The queue is held: the turn was stopped, so what is queued waits for the next turn to end,
    /// or to be sent by hand, instead of going out now.
    #[serde(
        default,
        rename = "queuePaused",
        skip_serializing_if = "std::ops::Not::not"
    )]
    #[cfg_attr(
        feature = "ts",
        ts(as = "Option<bool>", optional, rename = "queuePaused")
    )]
    pub queue_paused: bool,
    /// When its status last changed (a turn started or ended, a request came up), in Unix
    /// seconds: how long ago it was last at work. A tab restored when the daemon starts takes it
    /// from when its conversation was last written; absent for one that has none yet.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub updated: Option<u32>,
    /// When it was pinned to the top of its workspace's list, in Unix seconds; pinned sessions
    /// are listed in the order they were pinned. Absent when it is not pinned.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub pinned: Option<u32>,
}

/// A plain shell open in a workspace (its Terminal tab), as every viewport shows it. The daemon
/// keeps the list, so a terminal opened on one device is there on the others; it ends when it is
/// closed, when its shell exits, or when the daemon stops.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct ShellSummary {
    /// The PTY id (`shell:<uuid>`), attached to like any session.
    pub id: String,
    /// Workspace-relative folder it started in ("" = the root).
    pub folder: String,
    pub title: String,
    /// The paired device that opened it; absent for the app on this computer.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub opened_by: Option<String>,
}

/// A conversation an agent of a workspace kept on disk, as the list of earlier ones shows it
/// (`ListConversations`): what can be picked up again where it stopped (`ResumeConversation`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct PastConversation {
    /// The agent's own id for it.
    pub id: String,
    /// The agent and the account of the workspace's it was had under.
    pub agent: String,
    pub account: String,
    /// The name it was given, or else the start of its first prompt.
    pub title: String,
    /// The start of the last thing asked in it, when that is not its first prompt.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub last_prompt: Option<String>,
    /// When it was last added to, in Unix seconds.
    pub updated: u32,
    /// The tab of the workspace's that already shows it, when one does.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub session: Option<String>,
}

/// Rail-facing summary of a workspace. `status` is the aggregate of its sessions.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct WorkspaceSummary {
    pub name: String,
    pub status: Status,
    /// Absolute path the folders are relative to (for building absolute paths in the viewport).
    pub root: String,
    pub folders: Vec<String>,
    pub accounts: Vec<AgentAccount>,
    pub sessions: Vec<SessionSummary>,
    /// The workspace's open shells, oldest first. Absent when there are none, and from a daemon
    /// older than the list.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    #[cfg_attr(feature = "ts", ts(as = "Option<Vec<ShellSummary>>", optional))]
    pub shells: Vec<ShellSummary>,
    /// The workspace's Browser tabs, oldest first. Absent when there are none, and from a daemon
    /// older than the list.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    #[cfg_attr(feature = "ts", ts(as = "Option<Vec<BrowserTab>>", optional))]
    pub browser_tabs: Vec<BrowserTab>,
    /// Its banners are silenced (`MuteWorkspace`). Absent when they are not.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    #[cfg_attr(feature = "ts", ts(as = "Option<bool>", optional))]
    pub muted: bool,
    /// Extra instructions appended to the agent's system prompt for this workspace's sessions.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub instructions: Option<String>,
    /// The workspace's color, as `#rrggbb`: its tile in the rail, its chip where sessions of
    /// several workspaces are listed. Absent when none was chosen; a viewport then picks one from
    /// the name.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub color: Option<String>,
}

/// A paired remote device (a phone). `pairingCode` holds this device's relay, room, and end-to-end
/// key; the desktop renders it as a QR for the mobile app to scan. Only ever sent to the trusted
/// local viewport, never over the relay.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct DeviceSummary {
    pub id: String,
    pub name: String,
    #[cfg_attr(feature = "ts", ts(rename = "pairingCode"))]
    #[serde(rename = "pairingCode")]
    pub pairing_code: String,
    /// Whether this device's phone is currently connected (live), by either route. A paired device
    /// with no phone attached is `false`.
    pub connected: bool,
    /// How the phone is connected, while it is: straight over the local network, or through the
    /// relay. Absent while it is not connected.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub route: Option<DeviceRoute>,
}

/// The way a paired device reaches the daemon.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "kebab-case")]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub enum DeviceRoute {
    /// A socket straight to the daemon, on a network the two share (the same Wi-Fi, a VPN).
    Direct,
    /// Through the relay, from anywhere.
    Relay,
}

/// What started the daemon, which says what kind of computer a client is connected to.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "kebab-case")]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub enum Launcher {
    /// The Soromi desktop app, which starts its own daemon and stops it when it quits.
    Desktop,
    /// `soromi` (or `soromi serve`) run by hand in a terminal.
    Cli,
    /// A system service (systemd): the daemon of a server, running with nobody at it.
    Service,
}

/// The computer the daemon runs on, as a client names it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct HostInfo {
    /// The computer's name: the one set in the system on a Mac ("Juan's MacBook Pro"), its
    /// host name elsewhere.
    pub name: String,
    /// `macos`, `linux` or `windows`.
    pub os: String,
    pub launcher: Launcher,
}

/// One usage window for an agent (e.g. the 5-hour session or the weekly cap). `percent` is 0-100;
/// `resetsAt` is a unix timestamp in seconds, when the window rolls over.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct UsageWindow {
    pub label: String,
    pub percent: f64,
    #[serde(rename = "resetsAt", default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(rename = "resetsAt", optional))]
    pub resets_at: Option<f64>,
}

/// An agent's plan usage, as read from that provider's usage API.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct AgentUsage {
    pub agent: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub plan: Option<String>,
    pub windows: Vec<UsageWindow>,
    /// Set instead of windows when usage could not be read but the account is signed in (e.g. the
    /// login lacks the scope the usage endpoint needs). A short, actionable line for the viewport.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub note: Option<String>,
}

/// The model an agent starts with under an account when a session names none: its own setting,
/// in its own file (`file`, home as `~`). `model` is absent when the account names none, so the
/// agent picks its built-in default; `error` says why the file couldn't be read.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct SavedModel {
    pub agent: String,
    pub account: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub model: Option<String>,
    pub file: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub error: Option<String>,
}

/// The plan usage of one login: an agent under an account. `usage` is absent when the login is out
/// (`signed_in` false) or its provider tells none.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(rename_all = "camelCase"))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct LoginUsage {
    pub account: String,
    pub agent: String,
    pub signed_in: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub usage: Option<AgentUsage>,
}

/// The relay used when pairing devices. Runtime-configurable (self-host) so the bundled app never
/// needs a rebuild to point at a different relay. Empty values fall back to the daemon's env vars,
/// then its compiled defaults.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct RemoteConfig {
    /// The relay WebSocket URL the daemon and paired phones dial (e.g. `wss://relay.example.com`).
    pub relay_url: String,
    /// Shared secret the daemon presents to the relay to create a room (self-host gate). Held only
    /// on the daemon (never in a pairing code); paired phones join by room id without it.
    pub access_key: String,
    /// Whether paired devices may connect straight to this computer when they share a network with
    /// it, instead of through the relay. On unless turned off. The link is end-to-end encrypted
    /// with the device's key either way, and nothing is served to a socket that does not hold one.
    #[serde(default = "enabled")]
    pub direct: bool,
}

fn enabled() -> bool {
    true
}

/// What the relay settings fall back to when left empty: this daemon's environment, or else what
/// it was built with. Shown in the settings screen in place of an empty field, so a setting the
/// user never touched reads as "the default" and not as a value they chose.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct RemoteDefaults {
    pub relay_url: String,
    pub access_key: String,
}

/// A Chromium-based browser installed on the computer, which the Browser tab can run pages in.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct BrowserInstall {
    /// What it is called ("Google Chrome").
    pub name: String,
    /// Its executable.
    pub path: String,
    /// The version it says it is, when it answered.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub version: Option<String>,
}

/// Where the Browser tab stands on this computer: whether it is on, the Chromium-based browsers
/// it could use, and the one it does (`None` while none is installed, when it cannot be on).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct BrowserStatus {
    pub enabled: bool,
    pub installed: Vec<BrowserInstall>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub path: Option<String>,
}

/// A page open in a workspace's Browser tab. Every viewport shows the same list.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct BrowserTab {
    /// `browser:<uuid>`, minted by the viewport that opened it.
    pub id: String,
    pub url: String,
    /// The page's title; empty until it has one.
    pub title: String,
    /// The paired device that opened it; absent for the app on this computer.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub opened_by: Option<String>,
}

/// Moving a Browser tab's page along its history, or reloading it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "kebab-case")]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub enum BrowserAction {
    Back,
    Forward,
    Reload,
    Stop,
}

/// What a viewport watching a page's stream does to it. Positions are in the page's own pixels,
/// from its top left, as `BrowserFrame` says how large it is.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase"
)]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub enum BrowserInput {
    /// A click, as a tap on a phone is.
    Tap { x: i32, y: i32 },
    /// The pointer pressed, moved or let go, for what a tap cannot do (a slider, a drag).
    Pointer {
        action: PointerAction,
        x: i32,
        y: i32,
    },
    /// Scrolling over a point, by this much.
    Wheel { x: i32, y: i32, dx: i32, dy: i32 },
    /// A key that types nothing by itself: `Enter`, `Backspace`, `Tab`, `Escape`, an arrow.
    Key { key: String },
    /// Text typed into whatever has the focus.
    Text { text: String },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "kebab-case")]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub enum PointerAction {
    Down,
    Move,
    Up,
}

/// A port something on the computer is listening on, which a Browser tab can open.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct LocalPort {
    pub port: u16,
    /// The program listening on it, when the computer says.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub process: Option<String>,
}

/// Which side has to update when a client and the daemon speak incompatible protocol versions.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "kebab-case")]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub enum IncompatibleAction {
    /// The client is older than the daemon supports.
    UpdateClient,
    /// The client is newer than the daemon.
    UpdateDaemon,
}

/// Viewport -> daemon. A discriminated union on `type`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(
    tag = "type",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase"
)]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub enum ClientMessage {
    /// The first message a client sends: its protocol version and a stable id for this install.
    /// Replied with `Welcome`, or `Incompatible` if the versions cannot talk; nothing else is
    /// answered until then. On a relay link a new `Hello` also marks a fresh client on the same
    /// daemon socket, resetting what was attached.
    Hello {
        protocol: u32,
        client_id: String,
        /// What a paired device is called, as its own system names it ("Pixel 9 Pro"): the
        /// computer lists it under that name. Absent from the desktop, and from older devices.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        device_name: Option<String>,
    },
    /// Round-trip probe: echoed back as `Pong` with the same nonce. Used to measure latency and to
    /// check that a connection is still alive.
    Ping {
        nonce: u32,
    },
    /// Start streaming a session to this viewport: its terminal or chat as it stands, then every
    /// change. `chat` is how much of the session's chat the viewport still holds from an earlier
    /// attach (the `log` and `seq` it was last given); the daemon answers `ChatResumed` and sends
    /// only what came after when that still lines up, and `ChatReset` with a fresh page otherwise.
    Attach {
        session: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        chat: Option<ChatCursor>,
    },
    /// Stop streaming a session to this viewport (it is no longer on screen). The session keeps
    /// running; attaching again replays its current state.
    Detach {
        session: String,
    },
    Input {
        session: String,
        data: String,
    },
    Resize {
        session: String,
        cols: u16,
        rows: u16,
    },
    OpenSession {
        workspace: String,
        agent: String,
        /// The account to bind this agent to. Optional when the workspace already binds the
        /// agent; required (and recorded) the first time an agent is used.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        account: Option<String>,
        /// How to open the tab: the real terminal (default) or the headless chat. Absent = terminal.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        mode: Option<SessionMode>,
    },
    CloseSession {
        session: String,
    },
    /// A chat-mode turn: send this text to the headless agent as a new user message. Gated by the
    /// same control model as terminal `Input`. `files` are pasted / attached images and documents.
    ChatTurn {
        session: String,
        text: String,
        #[serde(default)]
        files: Vec<ChatFile>,
    },
    /// Queue a chat turn: sent as the next turn once the running one ends, instead of steering it
    /// (as a `ChatTurn` sent mid-turn does). Sent while the agent is idle and nothing is queued,
    /// it goes out at once. Gated by control, like a turn.
    ChatQueue {
        session: String,
        text: String,
        #[serde(default)]
        files: Vec<ChatFile>,
    },
    /// Take a message out of a chat's queue by its `QueuedTurn` id: `send` sends it now (steering a
    /// turn that is running), otherwise it is dropped. Gated by control.
    ChatUnqueue {
        session: String,
        id: String,
        #[serde(default)]
        send: bool,
    },
    /// Change what a queued message says, by its `QueuedTurn` id, keeping its place and its files.
    /// One already sent is not changed: replied with `Error`. Gated by control.
    ChatEditQueued {
        session: String,
        id: String,
        text: String,
    },
    /// All of a queued message's text, to edit one whose summary is cut. Replied with
    /// `QueuedText`, or `Error` when it is no longer queued.
    ChatQueuedText {
        session: String,
        id: String,
    },
    /// Interrupt the headless agent's current turn (the composer's stop button). Gated by control.
    /// The session's queue is held (see `SessionSummary::queue_paused`), not sent.
    ChatInterrupt {
        session: String,
    },
    /// Answer a pending tool approval (headless chat): `allow=false` denies it. Gated by control.
    ChatApprovalResponse {
        session: String,
        id: String,
        allow: bool,
        /// For an MCP server's request (`ToolApproval::form`): what was filled in, by field name,
        /// as text. Fields left out take their defaults.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        values: Option<std::collections::BTreeMap<String, String>>,
    },
    /// Change a chat session's permission mode (the composer dropdown). Applied live and persisted.
    ChatPermissionMode {
        session: String,
        mode: PermissionMode,
    },
    /// Change a chat session's model + reasoning effort (the composer's model dropdown). Both `None`
    /// resets to the provider default. Applied live (`/model` / `/effort`) and persisted.
    ChatSetModel {
        session: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        model: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        effort: Option<String>,
    },
    /// Run a bare slash command in a chat session (e.g. `/compact`, `/clear`) — sent to the agent as a
    /// command, not recorded as a user message. The composer's context controls use this.
    ChatCommand {
        session: String,
        command: String,
    },
    /// Follow one background agent's own conversation (its prompt, tool calls and replies), by the
    /// `id` its `SubAgent` carries: replied with `AgentLog`s, the latest of it first and then what
    /// it adds, until another agent is watched or `agent` is absent (stop). One at a time.
    WatchAgent {
        session: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        agent: Option<String>,
    },
    /// Request the page of messages just before the `loaded` most recent the viewport already holds
    /// (the "Load earlier" button). The daemon replies with a `ChatHistory` to prepend.
    ChatLoadEarlier {
        session: String,
        loaded: u32,
    },
    /// Ask for the bytes of a file attached to a chat message, which chat events leave out
    /// (`ChatFile::deferred`). `log` and `seq` say which message, `index` which of its files. The
    /// daemon replies with `ChatFileData`, or not at all if there is no such file.
    ChatFetchFile {
        session: String,
        log: String,
        seq: u32,
        index: u32,
    },
    /// Switch a tab between the terminal and headless chat. The daemon tears down the current backend
    /// and resumes the same conversation in the other. Gated by control.
    SwitchMode {
        session: String,
        mode: SessionMode,
    },
    /// Changes a tab's agent (e.g. Claude -> Codex) or its account. The daemon rebinds the tab and
    /// restarts its backend. Providers don't share a transcript, so under another agent the
    /// conversation starts fresh; under another account of the same agent it carries on where the
    /// provider can take it along (`ProviderModels::carries_conversation`). `account` binds the
    /// agent the first time it's used in the workspace (like `OpenSession`); optional when already
    /// bound.
    SetSessionAgent {
        session: String,
        agent: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        account: Option<String>,
    },
    /// Hands a chat's conversation over to another of the workspace's accounts for the same agent:
    /// everything said so far is copied into that account, replacing any copy it has (the
    /// conversation goes on where it was last handed), and the conversation goes on there. With
    /// `keep`, this chat stays as it is and the copy opens as a chat of its own, reused when handed
    /// over again (replied with `SessionOpened`); otherwise this chat itself moves. What cannot be
    /// handed over is answered with `Error`. Gated by control.
    HandOverSession {
        session: String,
        account: String,
        #[serde(default)]
        keep: bool,
    },
    /// Renames a tab. An empty `title` clears the custom name (back to the account label).
    RenameSession {
        session: String,
        title: String,
    },
    /// Pins a session to the top of its workspace's list, or unpins it. Kept with the workspace,
    /// so every viewport shows it and it outlives a restart.
    PinSession {
        session: String,
        pinned: bool,
    },
    /// The conversations a workspace's agents kept on disk for it, newest first, to pick one up
    /// again. With `query`, only those that mention it (in their name, or in what was said).
    /// Replied with `ConversationList`.
    ListConversations {
        workspace: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        query: Option<String>,
    },
    /// Opens a tab that carries on one of those conversations where it stopped, its history
    /// shown. `mode` is how the tab runs (absent: a chat). Replied with `SessionOpened`; for a
    /// conversation a tab already shows, that tab.
    ResumeConversation {
        workspace: String,
        conversation: String,
        agent: String,
        account: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        mode: Option<SessionMode>,
    },
    ListWorkspaces,
    OpenWorkspace {
        dir: String,
    },
    CreateSpace {
        name: String,
        root: String,
        agent: String,
        account: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        folders: Option<Vec<String>>,
        /// Every agent it is set up with and the account each runs under, `agent` and `account`
        /// among them; absent for those alone.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        accounts: Option<Vec<AgentAccount>>,
        /// Its color, as `#rrggbb`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        color: Option<String>,
    },
    RemoveSpace {
        workspace: String,
    },
    /// Reorders the workspaces to match `order` (the full list of workspace names, top to bottom).
    /// Persisted and broadcast, so the new order shows on every viewport.
    ReorderSpaces {
        order: Vec<String>,
    },
    MuteWorkspace {
        workspace: String,
        muted: bool,
    },
    ListDir {
        workspace: String,
        path: String,
    },
    ReadFile {
        workspace: String,
        path: String,
    },
    /// Save an edited file back to disk (the file editor). Path is workspace-relative and validated
    /// against the workspace root, like `ReadFile`. The daemon replies with `FileSaved` or `Error`.
    WriteFile {
        workspace: String,
        path: String,
        content: String,
    },
    /// Lists one of the computer's folders, outside any workspace, for picking a new workspace's
    /// folders where there is no file dialog of the computer's own (the phone): `path` absolute, or
    /// `~/…`; absent, the home folder. Replied with `FolderListing`, or an `Error`.
    BrowseFolders {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        path: Option<String>,
    },
    /// Moves a file or folder of a workspace to the computer's Trash, where it can be restored from.
    /// The workspace's root and the folders it is made of are refused. Replied with `PathTrashed`,
    /// or an `Error`.
    TrashPath {
        workspace: String,
        path: String,
    },
    /// Open an ad-hoc shell PTY for a workspace, rooted at `folder` (workspace-relative; "" = root).
    /// The client mints `shell` as `shell:<uuid>`, then `Attach`es to it like any session. The
    /// daemon names it and adds it to the workspace's `shells`, which every viewport shows; asked
    /// again for a shell it already has, it does nothing. `CloseSession` closes it everywhere.
    OpenShell {
        workspace: String,
        shell: String,
        folder: String,
    },
    /// Renames a shell, for every viewport. An empty `title` is ignored.
    RenameShell {
        shell: String,
        title: String,
    },
    /// The git working-tree status of one of a workspace's folders (read-only source-control
    /// view). `folder` is workspace-relative ("" = the root): a workspace made of several
    /// repositories has one status per folder. Replied with `GitStatus`.
    GitStatus {
        workspace: String,
        #[serde(default)]
        folder: String,
    },
    /// The unified diff for one changed file of the repository at `folder`. `staged` selects the
    /// index diff (`--cached`) vs the worktree diff. Replied with `GitDiff`.
    GitDiff {
        workspace: String,
        #[serde(default)]
        folder: String,
        path: String,
        staged: bool,
    },
    /// The open pull requests of the repository at `folder` that concern the person: the ones they
    /// opened, and the ones they were asked to review (from the GitHub CLI, signed in as them).
    /// `fresh` asks GitHub again rather than taking the last answer, kept for a minute. Replied
    /// with `PullRequests`.
    PullRequests {
        workspace: String,
        #[serde(default)]
        folder: String,
        #[serde(default)]
        fresh: bool,
    },
    /// One pull request of the repository at `folder` in full, by number: any of them, listed or
    /// not. Replied with `PullRequest`.
    PullRequest {
        workspace: String,
        #[serde(default)]
        folder: String,
        number: u32,
    },
    /// A picture the viewport cannot fetch itself: an attachment on GitHub
    /// (`github.com/user-attachments/…`, `…githubusercontent.com`), which only serves to a
    /// signed-in request; the daemon asks with the GitHub CLI's token. Replied with `Image`.
    FetchImage {
        url: String,
    },
    ListSkills {
        session: String,
    },
    /// Moves one of a session's commands or skills, as `SkillList` names it, to the computer's
    /// Trash: a command's file, a skill's folder. Replied with the session's new `SkillList`.
    TrashSkill {
        session: String,
        name: String,
        kind: SkillKind,
        scope: SkillScope,
    },
    /// Request the per-provider model catalogs (the composer's model picker). Replied with
    /// `ModelCatalog`. The GUI sends this once on connect.
    ListModels,
    /// Asks each agent installed on the computer which models it offers now, so a model released
    /// since Soromi's own list was written shows up. Every viewport gets the new `ModelCatalog`;
    /// the one that asked also gets `ModelsRefreshed`.
    RefreshModels,
    ListAccounts,
    SaveAccount {
        profile: AccountProfile,
    },
    DeleteAccount {
        name: String,
    },
    SetKeepAwakeMode {
        mode: KeepAwakeMode,
    },
    ExportSpace {
        workspace: String,
    },
    CheckProvider {
        provider: String,
        config_dir: String,
    },
    /// Opens a page in a workspace's Browser tabs, which every viewport then shows. The client
    /// mints `tab` as `browser:<uuid>`; asked again for a tab it already has, it does nothing. A
    /// bare address is completed (`3000` is `http://localhost:3000`). Nothing runs until a viewport
    /// watches it (`BrowserWatch`). Refused with `BrowserFailed` while the Browser tab is off.
    BrowserOpen {
        workspace: String,
        tab: String,
        url: String,
    },
    /// Closes a Browser tab, for every viewport.
    BrowserClose {
        tab: String,
    },
    /// Sends a Browser tab to an address. Driving it needs control, as typing in a terminal does.
    BrowserNavigate {
        tab: String,
        url: String,
    },
    /// Moves a Browser tab along its history, or reloads it.
    BrowserGo {
        tab: String,
        action: BrowserAction,
    },
    /// Watches a Browser tab's page as a stream, at this size (the page lays itself out for it),
    /// starting the page if it is not running. Answered with `BrowserState` and `BrowserFrame`s,
    /// each to be acknowledged (`BrowserFrameAck`). Sent again, it only changes the size; the last
    /// viewport to ask sets it. `scale` is the screen's pixels per page pixel, in hundredths.
    BrowserWatch {
        tab: String,
        width: u32,
        height: u32,
        scale: u32,
        /// Lays the page out as a phone's browser would.
        mobile: bool,
    },
    /// Stops watching a Browser tab. The page keeps running for a while, in case of a return.
    BrowserUnwatch {
        tab: String,
    },
    /// A frame was drawn. The next is only sent once the ones before it are, so a slow link gets
    /// fewer frames rather than older ones.
    BrowserFrameAck {
        tab: String,
        seq: u32,
    },
    /// Clicks, scrolls and types into a Browser tab's page. Driving it needs control.
    BrowserInput {
        tab: String,
        input: BrowserInput,
    },
    /// Where a Browser tab has gone in a view of the viewport's own (the desktop app shows pages
    /// itself, rather than watching a stream): the list every viewport shows follows it, and a page
    /// started later starts there. A page already running stays where it is: two views of a site
    /// that sends each somewhere else (signed in here, not there) would otherwise chase each other.
    BrowserReport {
        tab: String,
        url: String,
        title: String,
    },
    /// The ports something on this computer is listening on, for a Browser tab to open. Answered
    /// with `LocalPorts`.
    ListPorts,
    /// Where the Browser tab stands: answered with `Browser`, the installed browsers looked for
    /// again first.
    GetBrowser,
    /// Turns the Browser tab on or off, and picks the browser it uses (`path`, one of those
    /// installed; `None` keeps the one picked). From the computer's own app only: it is a setting
    /// of the computer's. Answered with `Browser`.
    SetBrowser {
        enabled: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        path: Option<String>,
    },
    /// The message a review session opens with (Settings › Code review). Replied with
    /// `ReviewTemplate`.
    GetReviewTemplate,
    /// Sets that message, with the pull request's fields as `{number}`, `{repo}`, `{title}`,
    /// `{head}`, `{base}`, `{author}`, `{url}`; blank goes back to Soromi's own. The computer's own
    /// app only. Replied with `ReviewTemplate`.
    SetReviewTemplate {
        template: String,
    },
    /// An agent's integrations (MCP servers) for an account, from the agent's own config for it
    /// (Settings › Integrations). `fresh` asks the agent's CLI how each stands again rather than
    /// answering from what it said within the last few minutes. A device may look too: it is told
    /// which there are and how each stands, not what they are set up with, and never has the CLI
    /// asked again. Replied with `Integrations`.
    ListIntegrations {
        agent: String,
        account: String,
        #[serde(default)]
        fresh: bool,
    },
    /// Asks how what integrations need on the machine stands, by id. The computer's own app only, as
    /// are the three that follow. Replied with `Requirements`.
    CheckRequirements {
        ids: Vec<String>,
    },
    /// Installs a requirement in one of the ways its `Requirement` offers, by that way's id. The
    /// command is the daemon's own: nothing of it is sent. Answered with `RequirementStep`s, then
    /// `Requirements`.
    InstallRequirement {
        id: String,
        way: String,
    },
    /// Signs a requirement in with its own login command. Answered as installing is.
    SignInRequirement {
        id: String,
    },
    /// Stops installing a requirement, or signing it in.
    CancelRequirement {
        id: String,
    },
    /// Adds an integration to the agent's own config for the account, replacing one of that name.
    /// The computer's own app only. Answered with `IntegrationChanged`, then `Integrations`.
    AddIntegration {
        agent: String,
        account: String,
        name: String,
        spec: IntegrationSpec,
        /// Comes back in `IntegrationChanged`, to tell this change's outcome.
        #[serde(default)]
        request: String,
    },
    /// Changes parts of one of the account's own integrations, leaving the rest of its entry as it
    /// is. Refused when the entry is no longer the one `revision` stands for. The computer's own
    /// app only. Answered with `IntegrationChanged`, then `Integrations`.
    EditIntegration {
        agent: String,
        account: String,
        name: String,
        revision: String,
        edit: IntegrationEdit,
        request: String,
    },
    /// Takes an integration out of the agent's config for the account (and out of the ones kept
    /// off), clearing the sign-in the agent keeps for it. The computer's own app only. Replied with `Integrations`.
    RemoveIntegration {
        agent: String,
        account: String,
        name: String,
    },
    /// Turns an integration off without losing it (kept aside until turned back on), or back on.
    /// The computer's own app only. Replied with `Integrations`.
    SetIntegrationEnabled {
        agent: String,
        account: String,
        name: String,
        enabled: bool,
    },
    /// Signs the agent in to one of its remote integrations, the agent's own way (its CLI's login,
    /// which opens the browser on this computer). Any page it names comes as `IntegrationLogin`,
    /// and `Integrations` follows once it is done. The computer's own app only.
    LoginIntegration {
        agent: String,
        account: String,
        name: String,
    },
    /// Brings another agent's integrations for an account over to this agent's for `account`, each
    /// as this agent can take it (the ones it cannot are left out and named). The computer's own
    /// app only. Replied with `Integrations`.
    CopyIntegrations {
        agent: String,
        account: String,
        from_agent: String,
        from_account: String,
        /// The ones to bring; absent for all that are on.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        names: Option<Vec<String>>,
        /// Comes back in `IntegrationChanged`, to tell this change's outcome.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        request: Option<String>,
    },
    /// Signs an account's agent in, that agent's own way (its CLI's sign-in command, run by the
    /// daemon for the account's config dir). Answered, to every viewport, with `SignIn` as it goes.
    /// From the computer, the agent may open its browser and finish by itself; from a device, it
    /// opens nothing here and gives a link that works wherever the person is. One per login at a
    /// time: starting it again starts it over.
    /// An empty `config_dir` is the agent's own default login (the `personal` account's).
    StartSignIn {
        provider: String,
        config_dir: String,
    },
    /// The code a sign-in's page showed, typed back (`SignInStep::Open` with `paste`).
    SignInCode {
        provider: String,
        config_dir: String,
        code: String,
    },
    /// Stops a sign-in that has not finished.
    CancelSignIn {
        provider: String,
        config_dir: String,
    },
    UpdateSpace {
        workspace: String,
        /// A new name for the workspace. Absent/empty keeps the current one; renaming fails if
        /// another workspace already has that name.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        name: Option<String>,
        accounts: Vec<AgentAccount>,
        /// The workspace's work folders (relative to its root). Changing them relaunches every tab
        /// so agents pick up the new `--add-dir` paths.
        folders: Vec<String>,
        /// A new root for the folders (their common parent), when adding a folder outside the
        /// current root shifts it. Absent keeps the existing root.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        root: Option<String>,
        /// Instructions appended to the agent's system prompt. Applies to sessions opened after
        /// the change. `None`/empty clears them.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        instructions: Option<String>,
        /// The workspace's color, as `#rrggbb`; empty takes it away (a viewport then picks one
        /// from the name). Absent keeps the current one, so a client that knows nothing of colors
        /// leaves it be.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        color: Option<String>,
    },
    /// Re-run the update check now (the "Check for updates" menu item).
    CheckUpdate,
    /// Pair a new remote device: mint a room + key, persist it, start dialing the relay for it,
    /// and reply with `DevicePaired` (whose `pairingCode` the desktop shows as a QR).
    CreateDevice {
        name: String,
    },
    /// Fetch plan usage for the workspace's agents (from each provider's usage API). Replies with
    /// `Usage`. Results are cached briefly on the daemon; `force` skips the cache (a manual refresh).
    RequestUsage {
        workspace: String,
        /// Skip the daemon's usage cache and re-fetch (a manual refresh). Defaults to false.
        #[serde(default)]
        force: bool,
    },
    /// Fetch the plan usage of logins: an agent under an account each, whichever workspaces use
    /// them; none named means every login there is. Replies with `LoginUsage`. Cached and forced as
    /// `RequestUsage` is.
    RequestLoginUsage {
        #[serde(default)]
        logins: Vec<AgentAccount>,
        #[serde(default)]
        force: bool,
    },
    /// The model each login (an agent under an account) starts with when a session names none.
    /// Replies with `SavedModels`, for the agents that have such a setting.
    ListSavedModels {
        #[serde(default)]
        logins: Vec<AgentAccount>,
    },
    /// Sets the model a login starts new sessions with, in the agent's own setting; `None` takes
    /// it out, so the agent picks its built-in default. Replies with `SavedModels` for that login,
    /// or `Error`. Not for paired devices.
    SetSavedModel {
        agent: String,
        account: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        model: Option<String>,
    },
    /// List paired devices (for the settings screen). Replies with `DeviceList`.
    ListDevices,
    /// Revoke a paired device: forget it and stop dialing its relay room. Replies with `DeviceList`.
    RevokeDevice {
        id: String,
    },
    /// Ask for the remote settings (for the settings screen). Replies with `RemoteConfig`.
    GetRemoteConfig,
    /// Set the remote settings (self-host). Persisted and applied to pairing live. Replies with
    /// `RemoteConfig`. Empty fields clear the override (fall back to env / default).
    SetRemoteConfig {
        config: RemoteConfig,
    },
    /// This viewport claims sole control of the terminals: it drives input and owns the size, and
    /// every other viewport goes on watching, read-only. Triggers a `Control` broadcast.
    TakeControl,
    /// Whether the app is on screen. From the desktop: while its window is focused, the daemon
    /// suppresses agent-event sounds and banners on this computer (the user is already looking at
    /// the app). From a paired device: while its app is on screen it is sent banners over its
    /// link; once it is not, they are pushed to it instead, if it registered for that
    /// (`RegisterPush`). A client that never says is taken to be on screen.
    SetFocused {
        focused: bool,
        /// From the desktop: whether someone is using this computer at all, in any app (it had
        /// input in the last few minutes, and its screen is neither locked nor asleep). While they
        /// are, the computer shows its banners and a phone that is put away is not pushed them.
        /// Absent from a device, and from a computer that cannot tell: nobody is taken to be here.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        here: Option<bool>,
    },
    /// This viewport shows notifications itself, so the daemon sends them here as `Notify`
    /// messages. From the Electron shell (native banners with the app identity) that is instead of
    /// the daemon firing its own. From a paired device it is beside whatever the computer does:
    /// the device is told of every banner, and decides by its own screen whether to show it.
    NotificationsNative {
        enabled: bool,
    },
    /// From a paired device: the token banners can be pushed to it with while its app is closed or
    /// behind another one, or `None` to stop. The daemon keeps it with the device and hands banners
    /// to the push service, which passes them on to Apple or Google. Sent again on every
    /// connection; ignored from anything that is not a paired device.
    RegisterPush {
        #[serde(default)]
        token: Option<String>,
    },
}

/// Daemon -> viewport. A discriminated union on `type`.
// No `Eq`: `Usage` carries `f64` utilization, which is `PartialEq` only.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(
    tag = "type",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase"
)]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub enum ServerMessage {
    /// Reply to `Hello`: the daemon's protocol version, its release version, and the computer it
    /// runs on with what started it. `host` is absent from a daemon older than it.
    Welcome {
        protocol: u32,
        version: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        host: Option<HostInfo>,
    },
    /// Reply to a `Hello` the daemon cannot serve, or to a client that skipped it. `action` says
    /// which side must update.
    Incompatible {
        protocol: u32,
        action: IncompatibleAction,
    },
    /// Echo of a `Ping`.
    Pong {
        nonce: u32,
    },
    /// Reply to `Attach` for a terminal session: its output arrives as binary frames tagged with
    /// `slot` (`[0x01][slot, big-endian u16][utf-8 bytes]`), not as a message.
    Attached {
        session: String,
        slot: u16,
    },
    /// The size of a session's terminal: sent after `Attached`, ahead of the first output, and again
    /// whenever the viewport in control resizes it. Output is drawn for this size, so a viewport
    /// that is only watching shows its terminal at it instead of at the size of its own pane.
    TerminalSize {
        session: String,
        cols: u16,
        rows: u16,
    },
    Status {
        session: String,
        status: Status,
    },
    /// A banner to show natively. Sent to a viewer that opted in via `NotificationsNative`: the
    /// Electron shell (and only while it is connected; otherwise the daemon fires the notification
    /// itself), and a paired device. `title` is the app name, `body` the text.
    /// `workspace`/`session` identify what the banner is about, so clicking it opens that tab.
    Notify {
        title: String,
        body: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        workspace: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        session: Option<String>,
        /// The tool request it is about, when there is one to answer from the banner (allow or
        /// deny, with `ChatApprovalResponse`).
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        approval: Option<String>,
    },
    SessionOpened {
        workspace: String,
        session: SessionSummary,
    },
    /// A session's agent was relaunched (its workspace folders or account changed). The viewport
    /// re-attaches so the terminal reflects the fresh process.
    SessionReset {
        session: String,
    },
    WorkspaceList {
        workspaces: Vec<WorkspaceSummary>,
    },
    /// One session's summary changed (status, activity, sub-agents, context). `status` is the
    /// workspace's new aggregate status. Current clients get this instead of a full `WorkspaceList`.
    SessionUpdated {
        workspace: String,
        status: Status,
        session: SessionSummary,
    },
    /// The slash commands a chat session's provider exposes, for the composer's `/` menu. Sent on
    /// attach and when the list changes.
    SessionCommands {
        session: String,
        commands: Vec<SlashCommand>,
    },
    /// The answer to `ListConversations`: `query` as asked, so a reply to an older search is
    /// told apart from the latest.
    ConversationList {
        workspace: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        query: Option<String>,
        conversations: Vec<PastConversation>,
    },
    WorkspaceOpened {
        workspace: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        warning: Option<String>,
    },
    Error {
        message: String,
    },
    DirListing {
        workspace: String,
        path: String,
        entries: Vec<DirEntry>,
    },
    FileContent {
        workspace: String,
        path: String,
        content: String,
        truncated: bool,
        binary: bool,
        /// The file is a picture of this media type (`image/png`, …), to be shown rather than read:
        /// `content` holds its bytes in base64, or nothing when it is larger than this viewport is
        /// sent (`truncated`).
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        image: Option<String>,
    },
    /// One of the computer's folders (`BrowseFolders`): where it is (absolute), the folder it is in
    /// (absent at the top), the home folder, the folders in it by name (no hidden ones), and
    /// whether it holds a `soromi.space.json` to import.
    FolderListing {
        path: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        parent: Option<String>,
        home: String,
        dirs: Vec<String>,
        space_file: bool,
    },
    /// A `TrashPath` succeeded: the file or folder at `path` is in the Trash, and whatever showed it
    /// (an open file, its rows in the tree) can let it go. Its folder's listing follows as usual.
    PathTrashed {
        workspace: String,
        path: String,
    },
    /// A `WriteFile` succeeded — the editor clears its unsaved state for this file.
    FileSaved {
        workspace: String,
        path: String,
    },
    /// The git working-tree status of a workspace's `folder` (reply to `GitStatus`). `repos` are
    /// the workspace's folders that are repositories ("" = the root), for a viewport to offer:
    /// the root, the folders the workspace is made of, and the directories right under the root.
    GitStatus {
        workspace: String,
        #[serde(default)]
        folder: String,
        status: GitStatusInfo,
        #[serde(default)]
        repos: Vec<String>,
    },
    /// The unified diff for one changed file (reply to `GitDiff`). `patch` is the raw `git diff`
    /// output; `truncated` marks that a very large diff was clipped.
    GitDiff {
        workspace: String,
        #[serde(default)]
        folder: String,
        path: String,
        staged: bool,
        patch: String,
        truncated: bool,
    },
    /// The pull requests of a repository (reply to `PullRequests`). `repo` is its `owner/name` and
    /// `viewer` who the GitHub CLI is signed in as. `error` says, in words for the person, why
    /// there are none to show: no CLI, not signed in, not a GitHub repository.
    PullRequests {
        workspace: String,
        #[serde(default)]
        folder: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        repo: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        viewer: Option<String>,
        #[serde(default)]
        pulls: Vec<PullRequestSummary>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        error: Option<String>,
    },
    /// One pull request in full (reply to `PullRequest`), or why it could not be fetched.
    PullRequest {
        workspace: String,
        #[serde(default)]
        folder: String,
        number: u32,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        detail: Option<PullRequestDetail>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        error: Option<String>,
    },
    /// A picture fetched for a viewport (reply to `FetchImage`): its bytes in base64 and their
    /// media type, or why not.
    Image {
        url: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        media_type: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        data: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        error: Option<String>,
    },
    SkillList {
        session: String,
        skills: Vec<Skill>,
    },
    /// The model-picker catalogs, keyed by provider (reply to `ListModels`, and to every viewport
    /// when they change).
    ModelCatalog {
        catalog: HashMap<String, ProviderModels>,
    },
    /// `RefreshModels` is done: the agents that could not say, if any.
    ModelsRefreshed {
        failed: Vec<ModelsRefreshFailure>,
    },
    KeepAwake {
        active: bool,
        mode: KeepAwakeMode,
    },
    AccountList {
        accounts: Vec<AccountProfile>,
    },
    SpaceExported {
        workspace: String,
        path: String,
    },
    ProviderStatus {
        provider: String,
        config_dir: String,
        logged_in: bool,
    },
    /// Where the Browser tab stands on this computer: in answer to `GetBrowser`, and to every
    /// viewport when it changes.
    Browser {
        status: BrowserStatus,
    },
    /// The message a review session opens with, as the person wrote it (reply to
    /// `GetReviewTemplate` / `SetReviewTemplate`); absent for Soromi's own.
    ReviewTemplate {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        template: Option<String>,
    },
    /// An agent's integrations for an account, in reply to the `…Integration…` requests. `path` is
    /// the agent's file they live in, for the person's bearings; `note` is anything worth saying
    /// about what was done (ones a copy left out); `error` is why nothing could be listed.
    Integrations {
        agent: String,
        account: String,
        path: String,
        items: Vec<Integration>,
        /// Other accounts whose agent reads the same file, so share the list.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        shared_with: Vec<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        note: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        error: Option<String>,
    },
    /// How what integrations need on the machine stands.
    Requirements {
        items: Vec<Requirement>,
    },
    RequirementStep {
        id: String,
        step: RequirementStep,
    },
    /// How an `AddIntegration`, `EditIntegration` or `CopyIntegrations` went, by its `request`; `error` when it did not.
    IntegrationChanged {
        request: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        error: Option<String>,
    },
    /// An integration's sign-in as it goes: a page to open when the agent names one rather than
    /// opening it itself; why it failed; or, with neither, that it finished well (`Integrations`
    /// follows with how it stands now).
    IntegrationLogin {
        agent: String,
        account: String,
        name: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        url: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        error: Option<String>,
    },
    /// A frame of a watched Browser tab, as a base64 JPEG of the page at `width` x `height` of its
    /// own pixels. Newest only: a viewport behind on acknowledging them misses some.
    BrowserFrame {
        tab: String,
        seq: u32,
        data: String,
        width: u32,
        height: u32,
    },
    /// Where a watched Browser tab's page is, sent as it changes.
    BrowserState {
        tab: String,
        url: String,
        title: String,
        loading: bool,
        can_go_back: bool,
        can_go_forward: bool,
    },
    /// A Browser tab could not do what was asked (the feature is off, its browser would not start,
    /// the page crashed). A viewport still watching it asks again with `BrowserWatch`.
    BrowserFailed {
        tab: String,
        message: String,
    },
    /// The ports something on this computer is listening on (`ListPorts`).
    LocalPorts {
        ports: Vec<LocalPort>,
    },
    /// How a sign-in (`StartSignIn`) is going. Sent to every viewport that has listed the accounts
    /// or started one, and again to one that lists them, for each still running.
    SignIn {
        provider: String,
        config_dir: String,
        step: crate::account::SignInStep,
    },
    /// A newer release exists. `url` opens the release page; `notes` is the changelog body.
    UpdateAvailable {
        version: String,
        url: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        notes: Option<String>,
    },
    /// The manual update check found nothing newer (only sent in reply to `CheckUpdate`).
    UpToDate,
    /// A device was just paired; `device.pairingCode` is shown as a QR to scan.
    DevicePaired {
        device: DeviceSummary,
    },
    /// The current set of paired devices (reply to `ListDevices` / `RevokeDevice`).
    DeviceList {
        devices: Vec<DeviceSummary>,
    },
    /// Plan usage for a workspace's agents (reply to `RequestUsage`). Agents whose usage could not
    /// be fetched are omitted.
    Usage {
        workspace: String,
        agents: Vec<AgentUsage>,
    },
    /// The plan usage of logins (reply to `RequestLoginUsage`). `all` when every login was asked
    /// for, so one it does not name is gone.
    LoginUsage {
        logins: Vec<LoginUsage>,
        all: bool,
    },
    /// All of a queued message's text (reply to `ChatQueuedText`).
    QueuedText {
        session: String,
        id: String,
        text: String,
    },
    /// The model logins start with (reply to `ListSavedModels` and `SetSavedModel`).
    SavedModels {
        models: Vec<SavedModel>,
    },
    /// The remote settings as they are set (reply to `GetRemoteConfig` / `SetRemoteConfig`):
    /// `config` holds only what the user overrode, with an empty field for anything left alone, and
    /// `defaults` what an empty field falls back to.
    RemoteConfig {
        config: RemoteConfig,
        defaults: RemoteDefaults,
    },
    /// Where a paired device can reach this computer without the relay: one WebSocket address per
    /// network the computer is on (`ws://192.168.1.20:8318`), empty when direct access is off. Sent
    /// to a device after its `Hello` and again whenever the addresses change; the device keeps them
    /// and tries them next to the relay, preferring one that answers.
    Routes {
        routes: Vec<String>,
    },
    /// The relay a paired device reaches this computer through when it is not on the same network
    /// (`wss://relay.example.com`). Sent to a device after its `Hello` and again whenever it changes
    /// (Settings → Remote): the device keeps it in its pairing, in place of the one its pairing code
    /// carried, so a computer that moves to another relay is still reached through it.
    Relay {
        url: String,
    },
    /// Who controls the terminals right now, from this viewport's perspective. `holder` is `None`
    /// when this viewport is the controller; otherwise it names the device in control, and this
    /// viewport watches read-only (its input and resizes are ignored) until it sends
    /// `TakeControl`. Pushed whenever control changes.
    Control {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        holder: Option<String>,
    },
    /// Chat events to add to the end of what the viewport holds: one as it happens, or the run a
    /// returning viewport missed. Every event has a place in its session's log, counting from 1, and
    /// `seq` is the place of the last one here — so the viewport knows what it holds up to, and can
    /// drop an event it was already sent.
    Chat {
        session: String,
        events: Vec<ChatEvent>,
        seq: u32,
    },
    /// The viewport's copy of a session's chat is void (first attach, a new or resumed conversation,
    /// or it fell too far behind): it clears the chat, approvals and streaming text it held. `log`
    /// names this run of the log and `seq` is the place of its last event; the events themselves
    /// follow as a `ChatHistory` page ending there. Both go back to the daemon in the next `Attach`.
    ChatReset {
        session: String,
        log: String,
        seq: u32,
    },
    /// Reply to an `Attach` whose `chat` cursor still lined up: the viewport keeps the events it
    /// holds (a `Chat` with what it missed follows if there is any) and drops the approvals and
    /// streaming text it held, which are sent again as they stand now.
    ChatResumed {
        session: String,
    },
    /// Reply to `ChatFetchFile`: the file, with its bytes.
    ChatFileData {
        session: String,
        log: String,
        seq: u32,
        index: u32,
        file: ChatFile,
    },
    /// Text for the assistant message currently streaming in. By default `text` is appended to what
    /// the viewport already holds; with `replace` it replaces it (sent on attach, on a resync, and
    /// with empty text when the live message has committed as a `Chat` event or the turn ended).
    /// Only headless "chat" sessions emit these.
    ChatDelta {
        session: String,
        text: String,
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        #[cfg_attr(feature = "ts", ts(as = "Option<bool>", optional))]
        replace: bool,
    },
    /// A tool call is waiting for the user to allow or deny it (headless chat, permission prompts).
    /// Sent on the `can_use_tool` control request; the turn is paused until answered.
    ChatApproval {
        session: String,
        approval: ToolApproval,
    },
    /// A pending approval was answered (here or by another viewer); viewports clear its panel.
    ChatApprovalResolved {
        session: String,
        id: String,
    },
    /// A page of earlier messages to prepend: the initial tail snapshot on attach, or a "load
    /// earlier" page. `has_more` is whether even-older messages remain on the daemon.
    ChatHistory {
        session: String,
        events: Vec<ChatEvent>,
        has_more: bool,
    },
    /// What a watched background agent did (`WatchAgent`). With `reset`, `events` replaces what
    /// the viewport holds (the latest of the log, `earlier` saying whether there is more before
    /// it); otherwise they follow on. Pictures in its tool results are left out.
    AgentLog {
        session: String,
        agent: String,
        events: Vec<ChatEvent>,
        reset: bool,
        earlier: bool,
    },
}

/// A tool call awaiting approval in the headless chat (`--permission-prompt-tool stdio`). `id` is the
/// CLI's control-request id we answer with; `name` / `path` / `body` render it like a tool card so
/// the user sees what they're approving. `kind` is the provider-agnostic category (a plan approval
/// renders its own review UI; edits are auto-approved under "accept edits") so the UI never matches a
/// provider's tool name.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct ToolApproval {
    pub id: String,
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub path: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub body: Option<String>,
    #[serde(default)]
    pub kind: ToolKind,
    /// Set when it is an MCP server asking for input (an elicitation) rather than a tool asking to
    /// run: `name` is then the server and `body` what it asks. Allowing it accepts, with the values
    /// sent in `ChatApprovalResponse`; denying it declines.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub form: Option<ApprovalForm>,
}

/// What an MCP server asks for: fields to fill in, or a page to open.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct ApprovalForm {
    /// The server asking, by the name it is configured under.
    pub server: String,
    /// What it asks, in its own words.
    pub message: String,
    /// A page to open and finish there, in place of fields.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub url: Option<String>,
    /// What to fill in, in the order the server gave; none for a plain yes or no.
    #[serde(default)]
    pub fields: Vec<FormField>,
}

/// One thing an MCP server asks to be filled in.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct FormField {
    /// The key its value is sent back under.
    pub name: String,
    /// What it is called, if the server said; else its `name`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub title: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub description: Option<String>,
    pub kind: FormFieldKind,
    #[serde(default)]
    pub required: bool,
    /// Its value to start with, as text (`"true"` for a box that starts checked).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub default: Option<String>,
    /// For a `choice`: what can be picked.
    #[serde(default)]
    pub choices: Vec<FormChoice>,
}

/// How a form field is filled in. Every value travels as text; the daemon turns it back into the
/// type the server asked for.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "kebab-case")]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub enum FormFieldKind {
    Text,
    Number,
    Integer,
    /// A box to check: `"true"` or `"false"`.
    Boolean,
    /// One of `choices`.
    Choice,
}

/// One of a choice field's options.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct FormChoice {
    pub value: String,
    pub label: String,
}

/// A file pasted or attached to a chat turn: base64 `data` plus its MIME type. Images and PDFs go to
/// the agent as image / document content blocks; text files are inlined as text.
///
/// In chat events sent to a viewport the bytes are left out: `data` is empty and `deferred` is set.
/// The viewport asks for them with `ChatFetchFile` when it shows the file.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct ChatFile {
    pub media_type: String,
    pub data: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub filename: Option<String>,
    /// The bytes were left out of this copy and are fetched on demand.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    #[cfg_attr(feature = "ts", ts(as = "Option<bool>", optional))]
    pub deferred: bool,
}

/// How much of a session's chat a viewport holds: everything up to event `seq` of the run of the
/// log named `log`. Both come from the daemon (`ChatReset`, then each `Chat`), and go back to it in
/// `Attach` so a returning viewport is sent only what it missed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub struct ChatCursor {
    pub log: String,
    pub seq: u32,
}

/// The provider-agnostic category of a tool call, assigned by each provider from its own raw tool
/// names (Claude's `Edit`/`Bash`/`Task`, Codex's `apply_patch`/`shell`, …). Everything downstream —
/// the tool card's icon, the activity line's verb, "is this an edit / a sub-agent / a plan" — keys
/// off this instead of matching one provider's tool names, so a new provider only maps its names to
/// these kinds (see `Provider::tool_kind`) and inherits the same output.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "lowercase")]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub enum ToolKind {
    /// Edits an existing file (Claude `Edit`/`MultiEdit`/`NotebookEdit`/`Update`).
    Edit,
    /// Writes/creates a whole file (Claude `Write`).
    Write,
    /// Runs a shell command (Claude `Bash`).
    Run,
    /// Reads a file (Claude `Read`).
    Read,
    /// Searches the codebase (Claude `Grep`/`Glob`).
    Search,
    /// Spawns a sub-agent (Claude `Task`/`Agent`).
    Agent,
    /// Loads a skill (Claude `Skill`).
    Skill,
    /// Proposes a plan / exits plan mode (Claude `ExitPlanMode`).
    Plan,
    /// Anything else.
    #[default]
    Other,
}

/// One structured entry from an agent's on-disk transcript, rendered by the mobile "chat" viewport
/// in place of the raw terminal. The daemon tails the agent's JSONL transcript (Claude first) and
/// parses each line into these; `id` ties a tool result back to its call.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase"
)]
#[cfg_attr(
    feature = "ts",
    ts(export, export_to = "../../../packages/protocol/src/generated/")
)]
pub enum ChatEvent {
    /// A prompt the user sent, with any attached files (images/documents) for inline thumbnails.
    User {
        text: String,
        // Left off the wire when empty, so the generated type has to say it may be missing.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        #[cfg_attr(feature = "ts", ts(as = "Option<Vec<ChatFile>>", optional))]
        files: Vec<ChatFile>,
    },
    /// Assistant prose (markdown).
    Assistant { text: String },
    /// Assistant reasoning, shown collapsed.
    Thinking { text: String },
    /// A tool the assistant invoked. `path` is the file it touched (if any); `body` is a renderable
    /// summary (a shell command, a diff, or short JSON). `kind` is the provider-agnostic category the
    /// provider assigned to the raw tool name, so the UI and activity labels never match tool names.
    Tool {
        id: String,
        name: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        path: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(feature = "ts", ts(optional))]
        body: Option<String>,
        // Not named `kind`: the enum is internally tagged `kind`, so the tool's category is `toolKind`.
        #[serde(default)]
        tool_kind: ToolKind,
    },
    /// The result of a tool call, tied to it by `id`. `files` are the pictures it returned (reading
    /// a screenshot, say), sent like a prompt's: without their bytes, fetched with `ChatFetchFile`.
    ToolResult {
        id: String,
        ok: bool,
        text: String,
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        #[cfg_attr(feature = "ts", ts(as = "Option<Vec<ChatFile>>", optional))]
        files: Vec<ChatFile>,
    },
    /// A system notice, not conversation (e.g. the turn was interrupted). Rendered as a centered
    /// marker, not a user/assistant message.
    Notice { text: String },
    /// What stopped the agent's turn, in its own words (a usage limit, a request that failed):
    /// shown as an error, not as something the agent said.
    Error { text: String },
}
