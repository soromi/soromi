//! The headless chat backend, abstracted over how a provider is driven. Claude runs one persistent
//! `stream-json` process ([`StreamJsonSession`]); Codex runs one process per turn
//! ([`ExecChatSession`]). Both expose the same channels, so this enum is a thin dispatcher and the
//! transport / chat UI never learn which backend a session uses.

use std::sync::Arc;

use tokio::sync::{broadcast, watch};

use soromi_protocol::{ChatFile, PermissionMode, SlashCommand, Status, SubAgent, ToolApproval};

use super::chat_log::ChatLog;
use super::delta::DeltaFrame;
#[cfg(doc)]
use super::delta::DeltaStream;
use super::exec_chat::ExecChatSession;
use super::stream_json::StreamJsonSession;

pub enum ChatSession {
    /// Claude: one persistent stream-json process.
    StreamJson(StreamJsonSession),
    /// Codex: one `exec` process per turn.
    Exec(ExecChatSession),
}

/// Dispatches a method to whichever backend this session is. `$self.$m(args)` on each arm.
macro_rules! dispatch {
    ($self:ident, $method:ident ( $( $arg:expr ),* )) => {
        match $self {
            ChatSession::StreamJson(s) => s.$method( $( $arg ),* ),
            ChatSession::Exec(s) => s.$method( $( $arg ),* ),
        }
    };
}

impl ChatSession {
    // ---- writes (async) -------------------------------------------------------------------------
    pub async fn send_turn(&self, text: &str, files: &[ChatFile]) {
        match self {
            ChatSession::StreamJson(s) => s.send_turn(text, files).await,
            ChatSession::Exec(s) => s.send_turn(text, files).await,
        }
    }
    /// The agent's own conversation id as it becomes known, for a backend that learns it itself
    /// (Codex, from its first turn). `None` for one whose id comes from its hooks (Claude).
    pub fn subscribe_resume_id(&self) -> Option<watch::Receiver<Option<String>>> {
        match self {
            ChatSession::StreamJson(_) => None,
            ChatSession::Exec(s) => Some(s.subscribe_resume_id()),
        }
    }
    pub async fn interrupt(&self) {
        match self {
            ChatSession::StreamJson(s) => s.interrupt().await,
            ChatSession::Exec(s) => s.interrupt().await,
        }
    }
    pub async fn respond_approval(
        &self,
        request_id: &str,
        allow: bool,
        values: Option<&std::collections::BTreeMap<String, String>>,
    ) {
        match self {
            ChatSession::StreamJson(s) => s.respond_approval(request_id, allow, values).await,
            ChatSession::Exec(s) => s.respond_approval(request_id, allow).await,
        }
    }
    pub async fn set_model(&self, model: Option<&str>, effort: Option<&str>) {
        match self {
            ChatSession::StreamJson(s) => s.set_model(model, effort).await,
            ChatSession::Exec(s) => s.set_model(model, effort).await,
        }
    }
    pub async fn set_permission_mode(&self, mode: PermissionMode) {
        match self {
            ChatSession::StreamJson(s) => s.set_permission_mode(mode).await,
            ChatSession::Exec(s) => s.set_permission_mode(mode).await,
        }
    }
    pub async fn run_command(&self, command: &str) {
        match self {
            ChatSession::StreamJson(s) => s.run_command(command).await,
            ChatSession::Exec(s) => s.run_command(command).await,
        }
    }

    // ---- reads (sync) ---------------------------------------------------------------------------
    pub fn status(&self) -> Status {
        dispatch!(self, status())
    }
    pub fn subscribe_status(&self) -> watch::Receiver<Status> {
        dispatch!(self, subscribe_status())
    }
    /// The transcript, for viewers to follow.
    pub fn chat_log(&self) -> &Arc<ChatLog> {
        dispatch!(self, chat_log())
    }
    /// The streaming text so far plus a feed of each change after it (see [`DeltaStream::attach`]).
    pub fn delta_attach(&self) -> (String, broadcast::Receiver<DeltaFrame>) {
        dispatch!(self, delta_attach())
    }
    pub fn subscribe_approval(&self) -> broadcast::Receiver<ToolApproval> {
        dispatch!(self, subscribe_approval())
    }
    pub fn subscribe_resolved(&self) -> broadcast::Receiver<String> {
        dispatch!(self, subscribe_resolved())
    }
    pub fn approval_snapshot(&self) -> Vec<ToolApproval> {
        dispatch!(self, approval_snapshot())
    }
    pub fn subagents(&self) -> Vec<SubAgent> {
        dispatch!(self, subagents())
    }
    pub fn subscribe_subagents(&self) -> watch::Receiver<Vec<SubAgent>> {
        dispatch!(self, subscribe_subagents())
    }
    pub fn commands(&self) -> Vec<SlashCommand> {
        dispatch!(self, commands())
    }
    pub fn subscribe_commands(&self) -> watch::Receiver<Vec<SlashCommand>> {
        dispatch!(self, subscribe_commands())
    }
    pub fn context_tokens(&self) -> Option<u32> {
        dispatch!(self, context_tokens())
    }
    pub fn subscribe_context(&self) -> watch::Receiver<Option<u32>> {
        dispatch!(self, subscribe_context())
    }
    pub fn shutdown(&self) {
        dispatch!(self, shutdown())
    }
}
