//! The headless "chat" backend: drives an agent (Claude) non-interactively over its `stream-json`
//! interface and produces the *same* `ChatEvent`s the terminal transcript does — so the existing
//! chat view renders it unchanged. No PTY. The agent is a piped child process (`tokio::process`); we
//! read newline-delimited JSON frames off its stdout and write user turns to its stdin. Approvals
//! (the `can_use_tool` control channel) and streaming deltas land in later phases. See
//! `plans/headless-agent-chat.md`.

use std::collections::{BTreeMap, HashMap};
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};

use serde_json::{Value, json};
use tokio::io::{AsyncBufReadExt, AsyncRead, AsyncWriteExt, BufReader};
use tokio::process::{Child, ChildStdin, Command};
use tokio::sync::{broadcast, watch};
use tokio::task::AbortHandle;

use std::path::Path;

use soromi_protocol::{
    ApprovalForm, ChatEvent, ChatFile, FormFieldKind, PermissionMode, SlashCommand, Status,
    SubAgent, ToolApproval, ToolKind,
};

use crate::providers::{ChatFrame, Provider};
use crate::sessions::chat_log::ChatLog;
use crate::sessions::delta::{DeltaFrame, DeltaStream};
use crate::sessions::subagents::Subagents;

const CHAT_CAPACITY: usize = 512;

/// A tool call the CLI is waiting on: what to show the user, plus the original input we echo back as
/// `updatedInput` when they allow it.
#[derive(Clone)]
struct Pending {
    approval: ToolApproval,
    input: Value,
}

/// One headless agent conversation. Cheap to clone via `Arc` so the transport can share it.
pub struct StreamJsonSession {
    child: Arc<Mutex<Child>>,
    stdin: Arc<tokio::sync::Mutex<ChildStdin>>,
    status_tx: Arc<watch::Sender<Status>>,
    status_rx: watch::Receiver<Status>,
    chat_log: Arc<ChatLog>,
    // The assistant message currently streaming in, token by token (from `stream_event` deltas). It
    // is not part of `chat_log` — the complete `assistant` frame commits that.
    delta: Arc<DeltaStream>,
    // Tool approvals: `approval_tx` announces a new `can_use_tool` request, `resolved_tx` announces
    // one was answered (so all viewers clear it), and `pending` holds the unanswered ones (for the
    // response's `updatedInput` and for a viewer attaching mid-approval).
    approval_tx: broadcast::Sender<ToolApproval>,
    resolved_tx: broadcast::Sender<String>,
    pending: Arc<Mutex<HashMap<String, Pending>>>,
    // Set when we send an interrupt; the CLI then reports the stop as a `user` message, which the
    // reader converts to a `Notice` (so the UI knows it was interrupted without matching the text).
    interrupted: Arc<AtomicBool>,
    // The agents the agent has running beside it. Mirrors the PTY session's tracking so a chat tab
    // can show "N agents working in the background" over its composer. Shared with the reader task
    // (which drives it via clones); `send_turn` also settles it when a fresh turn begins.
    active_subagents: Arc<Mutex<Subagents>>,
    subagents_tx: Arc<watch::Sender<Vec<SubAgent>>>,
    subagents_rx: watch::Receiver<Vec<SubAgent>>,
    // The provider's slash commands ("actions"), captured once from the `system/init` frame. Empty
    // for providers that don't expose them (the capability signal for the chat `/` menu).
    #[allow(dead_code)]
    commands_tx: Arc<watch::Sender<Vec<SlashCommand>>>,
    commands_rx: watch::Receiver<Vec<SlashCommand>>,
    // Tokens the conversation currently occupies (last turn's prompt + cache), for the context meter.
    #[allow(dead_code)]
    context_tx: Arc<watch::Sender<Option<u32>>>,
    context_rx: watch::Receiver<Option<u32>>,
    // The permission mode we enforce on `can_use_tool` requests: the CLI routes every tool here (our
    // `--permission-prompt-tool`), so bypass / auto-accept are applied on our side (the CLI's live
    // `set_permission_mode` doesn't reliably switch into bypass). Shared with the reader.
    permission_mode: Arc<Mutex<PermissionMode>>,
    // This session's provider, so live controls (model/effort commands, permission flag, attachment
    // blocks) use the provider's own vocabulary rather than hardcoding Claude's here.
    provider: &'static dyn Provider,
    reader: Option<AbortHandle>,
}

impl StreamJsonSession {
    /// Spawns the headless agent (its stream-json command comes from the provider) with piped stdio.
    /// `env` replaces the process environment when `Some` (the account's config dir + `SOROMI_*`),
    /// mirroring the PTY launch; `None` inherits the daemon's.
    pub fn spawn(
        provider: &'static dyn Provider,
        program: &str,
        args: &[String],
        cwd: &str,
        env: Option<&[(String, String)]>,
        // The prior conversation, parsed from the on-disk transcript, so a resumed chat backend shows
        // its history immediately. Empty for a fresh conversation. The CLI does not replay the
        // transcript on stdout when resuming, so without this seed a switched-in tab would be blank.
        seed: Vec<ChatEvent>,
        // The tab's permission mode (also its launch `--permission-mode` flag), enforced on approvals.
        permission_mode: PermissionMode,
    ) -> anyhow::Result<Self> {
        let mut cmd = Command::new(program);
        cmd.args(args)
            .current_dir(cwd)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            // Keep the agent's own diagnostics on our stderr; only stdout is the protocol.
            .stderr(Stdio::inherit())
            .kill_on_drop(true);
        for key in crate::system::DAEMON_ONLY {
            cmd.env_remove(key);
        }
        if let Some(env) = env {
            cmd.env_clear();
            for (key, value) in env {
                cmd.env(key, value);
            }
        }

        let mut child = cmd.spawn()?;
        // Where this account's agent keeps its MCP servers, and where this session has them: what
        // its init frame says of them is filed there, for Settings › Integrations.
        let servers_at = crate::integrations::file_of(provider, env)
            .map(|file| (file, std::path::PathBuf::from(cwd)));
        let stdout = child
            .stdout
            .take()
            .ok_or_else(|| anyhow::anyhow!("child has no stdout"))?;
        let stdin = child
            .stdin
            .take()
            .ok_or_else(|| anyhow::anyhow!("child has no stdin"))?;

        let (status_tx, status_rx) = watch::channel(Status::Idle);
        let status_tx = Arc::new(status_tx);
        let chat_log = Arc::new(ChatLog::new(seed));
        let delta = Arc::new(DeltaStream::new(CHAT_CAPACITY));
        let (approval_tx, _) = broadcast::channel(CHAT_CAPACITY);
        let (resolved_tx, _) = broadcast::channel(CHAT_CAPACITY);
        let pending: Arc<Mutex<HashMap<String, Pending>>> = Arc::new(Mutex::new(HashMap::new()));
        let interrupted = Arc::new(AtomicBool::new(false));
        let active_subagents = Arc::new(Mutex::new(Subagents::default()));
        let (subagents_tx, subagents_rx) = watch::channel(Vec::new());
        let subagents_tx = Arc::new(subagents_tx);
        // Seed the `/` menu with the provider's built-in commands so it works before the first turn —
        // Claude only reports its full list in `system/init`, which it emits only after a turn is sent.
        // The real list (with plugin/MCP commands) replaces this once it arrives.
        let (commands_tx, commands_rx) = watch::channel(provider.default_commands(Path::new(cwd)));
        let commands_tx = Arc::new(commands_tx);
        let (context_tx, context_rx) = watch::channel(None);
        let context_tx = Arc::new(context_tx);
        let permission_mode = Arc::new(Mutex::new(permission_mode));
        let stdin = Arc::new(tokio::sync::Mutex::new(stdin));

        // Handshake: the control channel (approvals) only wakes up after an `initialize` request.
        {
            let stdin = stdin.clone();
            tokio::spawn(async move {
                let init = json!({
                    "type": "control_request",
                    "request_id": "init-1",
                    "request": { "subtype": "initialize", "hooks": {} },
                })
                .to_string();
                let mut guard = stdin.lock().await;
                let _ = guard.write_all(init.as_bytes()).await;
                let _ = guard.write_all(b"\n").await;
                let _ = guard.flush().await;
            });
        }

        let reader = spawn_reader(
            stdout,
            provider,
            chat_log.clone(),
            status_tx.clone(),
            delta.clone(),
            approval_tx.clone(),
            resolved_tx.clone(),
            pending.clone(),
            interrupted.clone(),
            active_subagents.clone(),
            subagents_tx.clone(),
            commands_tx.clone(),
            context_tx.clone(),
            permission_mode.clone(),
            stdin.clone(),
            servers_at,
        );

        Ok(Self {
            child: Arc::new(Mutex::new(child)),
            stdin,
            status_tx,
            status_rx,
            chat_log,
            delta,
            approval_tx,
            resolved_tx,
            pending,
            interrupted,
            active_subagents,
            subagents_tx,
            subagents_rx,
            commands_tx,
            commands_rx,
            context_tx,
            context_rx,
            permission_mode,
            provider,
            reader: Some(reader),
        })
    }

    /// Sends a user turn: writes the stream-json user envelope to stdin, marks the tab running, and
    /// records the message locally (the CLI does not echo the user's prompt back on stdout, so the
    /// chat view would otherwise never show it). `files` are pasted/attached images and documents.
    ///
    /// Sending while the agent is already working *steers* the turn: the CLI queues the message and
    /// folds it into the running turn (or runs it as the next turn). We keep any in-flight streaming
    /// partial in that case (only a fresh turn drops it).
    pub async fn send_turn(&self, text: &str, files: &[ChatFile]) {
        let steering = !matches!(self.status(), Status::Idle);
        // With no attachments a plain string content is simplest; otherwise a content-block array
        // (text + image/document blocks) so the agent receives what was pasted.
        let content = if files.is_empty() {
            Value::String(text.to_string())
        } else {
            let mut blocks = vec![json!({ "type": "text", "text": text })];
            for file in files {
                if let Some(block) = self.provider.attachment_block(file) {
                    blocks.push(block);
                }
            }
            Value::Array(blocks)
        };
        let envelope = json!({ "type": "user", "message": { "role": "user", "content": content } })
            .to_string();
        {
            let mut stdin = self.stdin.lock().await;
            let _ = stdin.write_all(envelope.as_bytes()).await;
            let _ = stdin.write_all(b"\n").await;
            let _ = stdin.flush().await;
        }
        let _ = self.status_tx.send(Status::Thinking);
        // A fresh turn drops any leftover streaming partial; steering leaves the live reply intact.
        if !steering {
            self.delta.reset();
            // The last turn's own agents do not belong to this one. Background ones carry on.
            if let Ok(mut active) = self.active_subagents.lock()
                && active.settle()
            {
                let _ = self.subagents_tx.send(active.list());
            }
        }
        // Record the prompt with its attachments so the bubble can show inline thumbnails (the wire
        // content already carries the binary; the CLI doesn't echo the prompt back).
        let event = ChatEvent::User {
            text: text.to_string(),
            files: files.to_vec(),
        };
        self.chat_log.push(event);
    }

    /// Interrupts the current turn (the composer's stop button): sends the stream-json `interrupt`
    /// control request. The CLI stops and emits a `result` frame, which the reader maps to idle.
    pub async fn interrupt(&self) {
        self.interrupted.store(true, Ordering::Relaxed);
        static SEQ: AtomicU64 = AtomicU64::new(1);
        let request_id = format!("interrupt-{}", SEQ.fetch_add(1, Ordering::Relaxed));
        let request = json!({
            "type": "control_request",
            "request_id": request_id,
            "request": { "subtype": "interrupt" },
        })
        .to_string();
        {
            let mut stdin = self.stdin.lock().await;
            let _ = stdin.write_all(request.as_bytes()).await;
            let _ = stdin.write_all(b"\n").await;
            let _ = stdin.flush().await;
        }
        // Settle to Idle now, so Stop is a guaranteed escape hatch even if there's no live turn to
        // interrupt (nothing would emit a settling `result`). If a turn really was running, the CLI
        // stops it; any frames that still arrive restore "working" until it actually halts.
        let _ = self.status_tx.send(Status::Idle);
    }

    /// Answers a pending tool approval: writes the `control_response` the CLI is blocked on. `allow`
    /// echoes the original input as `updatedInput`; a deny sends a short message. An MCP server's
    /// request is accepted with what was filled in (`values`), or declined. The turn resumes.
    pub async fn respond_approval(
        &self,
        request_id: &str,
        allow: bool,
        values: Option<&BTreeMap<String, String>>,
    ) {
        let Some(entry) = self.pending.lock().unwrap().remove(request_id) else {
            return;
        };
        let decision = match (&entry.approval.form, allow) {
            (Some(form), true) => {
                json!({ "action": "accept", "content": form_answer(form, values) })
            }
            (Some(_), false) => json!({ "action": "decline" }),
            (None, true) => json!({ "behavior": "allow", "updatedInput": entry.input }),
            (None, false) => json!({ "behavior": "deny", "message": "The user denied this tool." }),
        };
        let response = json!({
            "type": "control_response",
            "response": { "subtype": "success", "request_id": request_id, "response": decision },
        })
        .to_string();
        {
            let mut stdin = self.stdin.lock().await;
            let _ = stdin.write_all(response.as_bytes()).await;
            let _ = stdin.write_all(b"\n").await;
            let _ = stdin.flush().await;
        }
        let _ = self.resolved_tx.send(request_id.to_string());
        // The agent runs again (allowed) or reacts to the denial; either way it's working, not idle.
        let _ = self.status_tx.send(Status::Thinking);
    }

    /// Changes the model + reasoning effort live (the composer's model dropdown), for this chat
    /// alone, with the provider's control requests. `model` `None` goes back to the account's
    /// default.
    pub async fn set_model(&self, model: Option<&str>, effort: Option<&str>) {
        static SEQ: AtomicU64 = AtomicU64::new(1);
        for control in self.provider.model_controls(model, effort) {
            let request = json!({
                "type": "control_request",
                "request_id": format!("model-{}", SEQ.fetch_add(1, Ordering::Relaxed)),
                "request": control,
            })
            .to_string();
            let mut stdin = self.stdin.lock().await;
            let _ = stdin.write_all(request.as_bytes()).await;
            let _ = stdin.write_all(b"\n").await;
            let _ = stdin.flush().await;
        }
    }

    /// Writes a bare slash command to the CLI as a user message (how headless mode invokes commands),
    /// without touching the chat log or status — for state-changing commands like `/model`.
    async fn send_command(&self, text: &str) {
        let envelope =
            json!({ "type": "user", "message": { "role": "user", "content": text } }).to_string();
        let mut stdin = self.stdin.lock().await;
        let _ = stdin.write_all(envelope.as_bytes()).await;
        let _ = stdin.write_all(b"\n").await;
        let _ = stdin.flush().await;
    }

    /// Changes the permission mode live (the composer dropdown). Records it so the reader enforces
    /// bypass / auto-accept on our side, and tells the CLI via a `set_permission_mode` control request
    /// (which drives plan mode and lets the CLI optimize when it honors the switch).
    pub async fn set_permission_mode(&self, mode: PermissionMode) {
        if let Ok(mut current) = self.permission_mode.lock() {
            *current = mode;
        }
        static SEQ: AtomicU64 = AtomicU64::new(1);
        let request = json!({
            "type": "control_request",
            "request_id": format!("mode-{}", SEQ.fetch_add(1, Ordering::Relaxed)),
            "request": { "subtype": "set_permission_mode", "mode": self.provider.permission_flag(mode) },
        })
        .to_string();
        let mut stdin = self.stdin.lock().await;
        let _ = stdin.write_all(request.as_bytes()).await;
        let _ = stdin.write_all(b"\n").await;
        let _ = stdin.flush().await;
    }

    pub fn subscribe_approval(&self) -> broadcast::Receiver<ToolApproval> {
        self.approval_tx.subscribe()
    }

    pub fn subscribe_resolved(&self) -> broadcast::Receiver<String> {
        self.resolved_tx.subscribe()
    }

    /// The tool approvals awaiting an answer right now, so a viewer attaching mid-turn sees them.
    pub fn approval_snapshot(&self) -> Vec<ToolApproval> {
        self.pending
            .lock()
            .map(|pending| pending.values().map(|p| p.approval.clone()).collect())
            .unwrap_or_default()
    }

    pub fn status(&self) -> Status {
        *self.status_rx.borrow()
    }

    pub fn subscribe_status(&self) -> watch::Receiver<Status> {
        self.status_rx.clone()
    }

    /// The agents running beside this session's agent, for the chat tab's "agents working" panel.
    pub fn subagents(&self) -> Vec<SubAgent> {
        self.subagents_rx.borrow().clone()
    }

    pub fn subscribe_subagents(&self) -> watch::Receiver<Vec<SubAgent>> {
        self.subagents_rx.clone()
    }

    /// The provider's slash commands ("actions") for this session, for the chat `/` menu. Empty until
    /// the `system/init` frame arrives, and for providers that don't expose them.
    pub fn commands(&self) -> Vec<SlashCommand> {
        self.commands_rx.borrow().clone()
    }

    pub fn subscribe_commands(&self) -> watch::Receiver<Vec<SlashCommand>> {
        self.commands_rx.clone()
    }

    /// Tokens the conversation currently occupies (last turn's prompt + cache), for the context meter.
    pub fn context_tokens(&self) -> Option<u32> {
        *self.context_rx.borrow()
    }

    pub fn subscribe_context(&self) -> watch::Receiver<Option<u32>> {
        self.context_rx.clone()
    }

    /// Runs a bare slash command (e.g. `/compact`, `/clear`) as a command message — not recorded in
    /// the chat log. The context controls (compact / clear) use this. Marks the tab working so the
    /// composer shows progress (compaction can take a while); the command's `result` frame returns it
    /// to idle, and a `compact_boundary` surfaces as a notice.
    pub async fn run_command(&self, command: &str) {
        self.send_command(command).await;
        let _ = self.status_tx.send(Status::Thinking);
    }

    /// The transcript, for viewers to follow. A viewport loads only its tail on attach (a long one
    /// is thousands of markdown trees) and pages back on demand.
    pub fn chat_log(&self) -> &Arc<ChatLog> {
        &self.chat_log
    }

    /// The assistant text streaming in right now (empty when nothing is mid-stream) and a feed of how
    /// it changes from here, so a viewer that attaches partway through a turn sees the in-progress
    /// reply and then each new piece exactly once.
    pub fn delta_attach(&self) -> (String, broadcast::Receiver<DeltaFrame>) {
        self.delta.attach()
    }

    /// Kills the child and stops the reader.
    pub fn shutdown(&self) {
        if let Ok(mut child) = self.child.lock() {
            let _ = child.start_kill();
        }
        if let Some(reader) = &self.reader {
            reader.abort();
        }
    }
}

impl Drop for StreamJsonSession {
    fn drop(&mut self) {
        if let Some(reader) = self.reader.take() {
            reader.abort();
        }
        self.shutdown();
    }
}

/// What an MCP server is sent back for its form: each field's value, as text from the viewport (or
/// its default), turned into the type the server asked for. One sent without any values is a yes
/// from somewhere that shows no form (a banner's Allow): a lone box to check is checked.
fn form_answer(form: &ApprovalForm, values: Option<&BTreeMap<String, String>>) -> Value {
    let mut content = serde_json::Map::new();
    let lone_box = form.fields.len() == 1 && form.fields[0].kind == FormFieldKind::Boolean;
    for field in &form.fields {
        let given = values.and_then(|values| values.get(&field.name)).cloned();
        let raw = match (given, values) {
            (Some(text), _) => text,
            (None, None) if lone_box => "true".to_string(),
            (None, _) => field.default.clone().unwrap_or_default(),
        };
        let raw = raw.trim();
        let value = match field.kind {
            FormFieldKind::Boolean => Value::Bool(raw == "true"),
            _ if raw.is_empty() => continue,
            FormFieldKind::Integer => match raw.parse::<i64>() {
                Ok(number) => json!(number),
                Err(_) => continue,
            },
            FormFieldKind::Number => match raw
                .parse::<f64>()
                .ok()
                .and_then(serde_json::Number::from_f64)
            {
                Some(number) => Value::Number(number),
                None => continue,
            },
            FormFieldKind::Text | FormFieldKind::Choice => Value::String(raw.to_string()),
        };
        content.insert(field.name.clone(), value);
    }
    Value::Object(content)
}

/// Follows the child's stdout, classifying each JSON frame and publishing the results.
#[allow(clippy::too_many_arguments)]
fn spawn_reader<R: AsyncRead + Unpin + Send + 'static>(
    stdout: R,
    provider: &'static dyn Provider,
    chat_log: Arc<ChatLog>,
    status_tx: Arc<watch::Sender<Status>>,
    delta: Arc<DeltaStream>,
    approval_tx: broadcast::Sender<ToolApproval>,
    resolved_tx: broadcast::Sender<String>,
    pending: Arc<Mutex<HashMap<String, Pending>>>,
    interrupted: Arc<AtomicBool>,
    active_subagents: Arc<Mutex<Subagents>>,
    subagents_tx: Arc<watch::Sender<Vec<SubAgent>>>,
    commands_tx: Arc<watch::Sender<Vec<SlashCommand>>>,
    context_tx: Arc<watch::Sender<Option<u32>>>,
    permission_mode: Arc<Mutex<PermissionMode>>,
    stdin: Arc<tokio::sync::Mutex<ChildStdin>>,
    servers_at: Option<(std::path::PathBuf, std::path::PathBuf)>,
) -> AbortHandle {
    // Clears the streaming partial and tells viewers the live message is gone (committed / ended).
    let clear_partial = {
        let delta = delta.clone();
        move || delta.reset()
    };

    // Drops the agents that ran within the turn from the "agents working" panel. Called when the
    // turn stops (settles Idle, or pauses for a plan/tool approval): those are done with. An agent
    // in the background is not, and stays until the provider says it stopped; it is often the very
    // reason the turn ended ("I'm waiting on the mapping to finish").
    let settle_subagents = {
        let active_subagents = active_subagents.clone();
        let subagents_tx = subagents_tx.clone();
        move || {
            if let Ok(mut active) = active_subagents.lock()
                && active.settle()
            {
                let _ = subagents_tx.send(active.list());
            }
        }
    };

    tokio::spawn(async move {
        let mut lines = BufReader::new(stdout).lines();
        while let Ok(Some(line)) = lines.next_line().await {
            // The context meter: a turn's prompt + cached tokens are the current context size; a
            // compaction frees it (reset to unknown until the next turn reports the new, smaller size).
            // The provider owns which of its frames/fields carry this.
            // The line is read once for all it says: a tool's whole output can be on one.
            let read = provider.read_chat_line(&line);
            if let Some(update) = read.context {
                let _ = context_tx.send(update);
            }
            // What the frame says of agents in the background, whatever else it is: most such
            // frames carry nothing for the conversation. Taken in ahead of the frame's own events.
            let tasks = read.tasks;
            if !tasks.is_empty()
                && let Ok(mut active) = active_subagents.lock()
                && active.apply(&tasks, &[])
            {
                let _ = subagents_tx.send(active.list());
            }
            match read.frame {
                ChatFrame::Events(events) => {
                    // The complete frame commits the message; drop the streaming stand-in.
                    clear_partial();
                    // Right after an interrupt, the CLI reports the stop as a `user` message — surface
                    // it as a system `Notice` instead (so the UI need not match the wording). The flag
                    // stays set through any tool_results until that user message is seen.
                    let events: Vec<ChatEvent> = events
                        .into_iter()
                        .map(|event| match event {
                            ChatEvent::User { text, .. }
                                if interrupted.swap(false, Ordering::Relaxed) =>
                            {
                                ChatEvent::Notice { text }
                            }
                            other => other,
                        })
                        .collect();
                    // An agent frame (assistant text, a tool call/result, reasoning) means work is
                    // happening: restore Thinking if a prior turn's `result` left us Idle after a
                    // mid-turn steer, so the "thinking" indicator doesn't vanish while it keeps going.
                    if matches!(*status_tx.borrow(), Status::Idle)
                        && events.iter().any(|e| {
                            !matches!(e, ChatEvent::Notice { .. } | ChatEvent::User { .. })
                        })
                    {
                        let _ = status_tx.send(Status::Thinking);
                    }
                    // Update the running agents (a tool call starts one; its return ends it, unless
                    // it went to the background) so the chat tab can show them over the composer.
                    // Only republish on a real change.
                    if let Ok(mut active) = active_subagents.lock()
                        && active.apply(&[], &events)
                    {
                        let _ = subagents_tx.send(active.list());
                    }
                    chat_log.extend(events);
                }
                ChatFrame::Delta(text) => {
                    // Streaming tokens mean the agent is generating: restore Thinking if a prior
                    // turn's `result` dropped us to Idle (e.g. after a mid-turn steer).
                    if matches!(*status_tx.borrow(), Status::Idle) {
                        let _ = status_tx.send(Status::Thinking);
                    }
                    delta.append(&text);
                }
                ChatFrame::Status(status) => {
                    if matches!(status, Status::Idle) {
                        clear_partial();
                        // Turn ended; don't let a never-delivered interrupt marker leak to the next.
                        interrupted.store(false, Ordering::Relaxed);
                        // The turn is over, and with it the agents that ran inside it.
                        settle_subagents();
                    }
                    // Every turn ends with exactly one `result`, so this always settles the status —
                    // it can never get stuck on "working". A follow-up sent mid-turn that the CLI runs
                    // as a *separate* next turn briefly shows Idle in the gap, then its frames restore
                    // Thinking (below); a folded follow-up just settles here when the whole turn ends.
                    let _ = status_tx.send(status);
                }
                ChatFrame::Approval(approval, input) => {
                    let approval = *approval;
                    // Enforce the permission mode on our side (the CLI routes every tool here): bypass
                    // allows everything, auto-accept allows edits. Otherwise surface it to the user.
                    let mode = permission_mode.lock().map(|m| *m).unwrap_or_default();
                    // An MCP server's question is the person's to answer, whatever the mode: it is
                    // not a tool asking to run, and accepting it blind fills in its form blind.
                    let auto_allow = approval.form.is_none()
                        && match mode {
                            PermissionMode::BypassPermissions => true,
                            PermissionMode::AcceptEdits => {
                                matches!(approval.kind, ToolKind::Edit | ToolKind::Write)
                            }
                            _ => false,
                        };
                    if auto_allow {
                        let response = json!({
                            "type": "control_response",
                            "response": {
                                "subtype": "success",
                                "request_id": approval.id,
                                "response": { "behavior": "allow", "updatedInput": input },
                            },
                        })
                        .to_string();
                        let mut guard = stdin.lock().await;
                        let _ = guard.write_all(response.as_bytes()).await;
                        let _ = guard.write_all(b"\n").await;
                        let _ = guard.flush().await;
                    } else {
                        // Park it (for the response + snapshot), announce it, and mark the tab waiting.
                        if let Ok(mut map) = pending.lock() {
                            map.insert(
                                approval.id.clone(),
                                Pending {
                                    approval: approval.clone(),
                                    input,
                                },
                            );
                        }
                        let _ = approval_tx.send(approval);
                        let _ = status_tx.send(Status::WaitingInput);
                        // Paused for the user (a plan/tool approval): the agents that ran within
                        // the turn so far are done.
                        settle_subagents();
                    }
                }
                ChatFrame::Withdrawn(id) => {
                    let removed = pending.lock().ok().and_then(|mut map| {
                        let removed = map.remove(&id);
                        removed.map(|_| map.is_empty())
                    });
                    if let Some(none_left) = removed {
                        let _ = resolved_tx.send(id);
                        // Nothing else waits on the person: the agent carries on.
                        if none_left {
                            let _ = status_tx.send(Status::Thinking);
                        }
                    }
                }
                ChatFrame::Init { commands, servers } => {
                    // The provider already annotated each command — publish once (the set is fixed).
                    if let Some(list) = commands {
                        let _ = commands_tx.send(list);
                    }
                    if let Some((file, cwd)) = &servers_at {
                        crate::integrations::record_seen(file, cwd, servers);
                    }
                }
                // Claude captures its conversation id via the session-start hook, not a chat frame.
                ChatFrame::SessionId(_) | ChatFrame::Ignore => {}
            }
        }
        // Stdout closed: the turn/process ended. Fall back to idle.
        clear_partial();
        let _ = status_tx.send(Status::Idle);
    })
    .abort_handle()
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use super::*;
    use crate::providers::ChatFrame;
    use crate::sessions::chat_log::LogFrame;
    use soromi_protocol::FormField;

    fn claude() -> &'static dyn Provider {
        crate::providers::provider("claude").expect("claude provider")
    }

    fn events(frame: ChatFrame) -> Vec<ChatEvent> {
        match frame {
            ChatFrame::Events(events) => events,
            _ => Vec::new(),
        }
    }

    /// A chat session whose agent is a shell command reading what it is sent.
    fn session(script: &str) -> StreamJsonSession {
        StreamJsonSession::spawn(
            claude(),
            "/bin/sh",
            &["-c".to_string(), script.to_string()],
            "/",
            None,
            Vec::new(),
            PermissionMode::default(),
        )
        .expect("the agent starts")
    }

    #[tokio::test]
    async fn a_message_with_a_picture_is_shown_to_whoever_is_watching() {
        let chat = session("cat > /dev/null");
        let (_, mut feed) = chat.chat_log().attach(None, 50);
        // A pasted screenshot: megabytes of base64.
        let picture = ChatFile {
            media_type: "image/png".into(),
            data: "A".repeat(3 * 1024 * 1024),
            filename: Some("shot.png".into()),
            deferred: false,
        };

        chat.send_turn("look at this", &[picture]).await;

        let frame = tokio::time::timeout(Duration::from_secs(5), feed.recv())
            .await
            .expect("the message is announced")
            .expect("an open feed");
        let LogFrame::Event { seq, event } = frame else {
            panic!("expected the message");
        };
        assert_eq!(seq, 1);
        let ChatEvent::User { text, files } = event else {
            panic!("expected the user's message");
        };
        assert_eq!(text, "look at this");
        // Announced without the picture's bytes, which are asked for separately.
        assert!(files[0].deferred && files[0].data.is_empty());
    }

    /// Waits up to five seconds for `check` to hold.
    async fn eventually(check: impl Fn() -> bool) -> bool {
        for _ in 0..100 {
            if check() {
                return true;
            }
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
        false
    }

    #[tokio::test]
    async fn an_mcp_servers_question_waits_for_the_person_even_when_tools_need_no_asking() {
        let out = tempfile::tempdir().unwrap();
        let answer = out.path().join("answer.json");
        let script = format!(
            r#"read init
printf '%s\n' '{{"type":"control_request","request_id":"e1","request":{{"subtype":"elicitation","mcp_server_name":"tablepro","message":"Allow a query on Stg?","mode":"form","requested_schema":{{"type":"object","properties":{{"approve":{{"type":"boolean","title":"Approve"}}}},"required":["approve"]}},"property_order":["approve"]}}}}'
read answer
printf '%s\n' "$answer" > '{}'
sleep 5"#,
            answer.display()
        );
        let chat = StreamJsonSession::spawn(
            claude(),
            "/bin/sh",
            &["-c".to_string(), script],
            "/",
            None,
            Vec::new(),
            PermissionMode::BypassPermissions,
        )
        .expect("the agent starts");

        assert!(eventually(|| !chat.approval_snapshot().is_empty()).await);
        let asked = chat.approval_snapshot().remove(0);
        assert_eq!(asked.name, "tablepro");
        assert_eq!(asked.form.as_ref().unwrap().fields[0].name, "approve");
        assert_eq!(*chat.subscribe_status().borrow(), Status::WaitingInput);

        // A banner's Allow: no values, so the lone box is checked.
        chat.respond_approval("e1", true, None).await;
        assert!(eventually(|| answer.exists()).await);
        let sent: Value =
            serde_json::from_str(std::fs::read_to_string(&answer).unwrap().trim()).unwrap();
        assert_eq!(
            sent,
            json!({
                "type": "control_response",
                "response": {
                    "subtype": "success",
                    "request_id": "e1",
                    "response": { "action": "accept", "content": { "approve": true } },
                },
            })
        );
        assert!(chat.approval_snapshot().is_empty());
    }

    #[tokio::test]
    async fn a_request_the_agent_takes_back_leaves_nothing_to_answer() {
        let chat = session(
            r#"read init
printf '%s\n' '{"type":"control_request","request_id":"t1","request":{"subtype":"can_use_tool","tool_name":"Bash","input":{"command":"ls"}}}'
sleep 0.5
printf '%s\n' '{"type":"control_cancel_request","request_id":"t1"}'
sleep 5"#,
        );
        let mut resolved = chat.subscribe_resolved();

        assert!(eventually(|| !chat.approval_snapshot().is_empty()).await);
        let gone = tokio::time::timeout(Duration::from_secs(5), resolved.recv())
            .await
            .expect("it is withdrawn")
            .unwrap();
        assert_eq!(gone, "t1");
        assert!(chat.approval_snapshot().is_empty());
        assert_eq!(*chat.subscribe_status().borrow(), Status::Thinking);
    }

    #[test]
    fn what_is_filled_in_goes_back_as_the_types_the_server_asked_for() {
        let field = |name: &str, kind, default: Option<&str>| FormField {
            name: name.into(),
            title: None,
            description: None,
            kind,
            required: false,
            default: default.map(str::to_string),
            choices: Vec::new(),
        };
        let form = ApprovalForm {
            server: "deploy".into(),
            message: "Where to?".into(),
            url: None,
            fields: vec![
                field("count", FormFieldKind::Integer, Some("2")),
                field("ratio", FormFieldKind::Number, None),
                field("region", FormFieldKind::Choice, None),
                field("dry", FormFieldKind::Boolean, None),
                field("note", FormFieldKind::Text, None),
            ],
        };
        let values: BTreeMap<String, String> = [
            ("ratio", "0.5"),
            ("region", "eu"),
            ("dry", "false"),
            ("note", "  "),
        ]
        .into_iter()
        .map(|(k, v)| (k.to_string(), v.to_string()))
        .collect();

        assert_eq!(
            form_answer(&form, Some(&values)),
            json!({ "count": 2, "ratio": 0.5, "region": "eu", "dry": false })
        );
        // Without values, only defaults go, and a box that is not alone stays unchecked.
        assert_eq!(
            form_answer(&form, None),
            json!({ "count": 2, "dry": false })
        );
    }

    #[test]
    fn parses_an_assistant_text_frame_as_a_chat_event() {
        let line = r#"{"type":"assistant","message":{"role":"assistant","content":[{"type":"text","text":"hello"}]}}"#;
        assert_eq!(
            events(claude().parse_chat_frame(line)),
            vec![ChatEvent::Assistant {
                text: "hello".into()
            }]
        );
    }

    #[test]
    fn parses_an_assistant_tool_use_frame() {
        let line = r#"{"type":"assistant","message":{"role":"assistant","content":[{"type":"tool_use","id":"t1","name":"Bash","input":{"command":"ls"}}]}}"#;
        assert_eq!(
            events(claude().parse_chat_frame(line)),
            vec![ChatEvent::Tool {
                id: "t1".into(),
                name: "Bash".into(),
                path: None,
                body: Some("ls".into()),
                tool_kind: ToolKind::Run,
            }]
        );
    }

    #[test]
    fn parses_a_user_tool_result_frame() {
        let line = r#"{"type":"user","message":{"role":"user","content":[{"type":"tool_result","tool_use_id":"t1","content":"out","is_error":false}]}}"#;
        assert_eq!(
            events(claude().parse_chat_frame(line)),
            vec![ChatEvent::ToolResult {
                id: "t1".into(),
                ok: true,
                text: "out".into(),
                files: Vec::new(),
            }]
        );
    }

    #[test]
    fn a_result_frame_ends_the_turn_as_idle() {
        let line = r#"{"type":"result","subtype":"success","session_id":"s","result":"done"}"#;
        assert!(matches!(
            claude().parse_chat_frame(line),
            ChatFrame::Status(Status::Idle)
        ));
    }

    #[test]
    fn system_init_without_commands_and_junk_frames_are_ignored() {
        assert!(matches!(
            claude().parse_chat_frame(r#"{"type":"system","subtype":"init","session_id":"s"}"#),
            ChatFrame::Ignore
        ));
        assert!(matches!(
            claude().parse_chat_frame(
                r#"{"type":"stream_event","event":{"type":"content_block_delta"}}"#
            ),
            ChatFrame::Ignore
        ));
        assert!(matches!(
            claude().parse_chat_frame("not json"),
            ChatFrame::Ignore
        ));
    }

    #[test]
    fn a_text_delta_stream_event_streams_as_a_delta() {
        let line = r#"{"type":"stream_event","event":{"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Hel"}}}"#;
        assert!(matches!(claude().parse_chat_frame(line), ChatFrame::Delta(text) if text == "Hel"));
        // A thinking delta (or any non-text delta) is not surfaced.
        let thinking = r#"{"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":"thinking_delta","thinking":"hmm"}}}"#;
        assert!(matches!(
            claude().parse_chat_frame(thinking),
            ChatFrame::Ignore
        ));
    }
}
