//! A generic **one-process-per-turn** chat pump. Some providers (Codex) don't hold a persistent
//! stream-json process like Claude — each turn is a fresh CLI run that emits events and exits. This
//! session is pure plumbing: it asks the provider for the turn's command (`chat_turn_command`), spawns
//! it, and maps each output line through `parse_chat_frame` / `context_tokens` onto the same channels
//! `StreamJsonSession` exposes — so the transport and chat UI drive it identically. No provider
//! specifics live here; they're all behind the `Provider` trait.

use std::process::Stdio;
use std::sync::{Arc, Mutex};

use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::{Child, Command};
use tokio::sync::{broadcast, watch};

use soromi_protocol::{
    ChatEvent, ChatFile, PermissionMode, SlashCommand, Status, SubAgent, ToolApproval,
};

use crate::providers::{ChatFrame, Provider};
use crate::sessions::chat_log::ChatLog;
use crate::sessions::delta::{DeltaFrame, DeltaStream};

const CHAT_CAPACITY: usize = 512;

/// One per-turn chat conversation. No process runs between turns; `send_turn` spawns one.
pub struct ExecChatSession {
    provider: &'static dyn Provider,
    program: String,
    cwd: String,
    env: Option<Vec<(String, String)>>,
    // The provider's own conversation id, captured from a `SessionId` frame and resumed next turn.
    resume_id: Arc<Mutex<Option<String>>>,
    // The same, for whoever keeps it so the conversation is picked up again after a restart.
    resume_tx: Arc<watch::Sender<Option<String>>>,
    model: Arc<Mutex<(Option<String>, Option<String>)>>,
    permission_mode: Arc<Mutex<PermissionMode>>,
    // The turn's process, so `interrupt` can kill it.
    child: Arc<tokio::sync::Mutex<Option<Child>>>,
    // Held for the whole of a turn: a turn sent while one runs waits for it to end, since each is
    // a process of its own that resumes the same conversation. Two at once would fight over it, and
    // the second's process would take the first's place in `child`, which kills the first.
    turn: Arc<tokio::sync::Mutex<()>>,

    status_tx: Arc<watch::Sender<Status>>,
    status_rx: watch::Receiver<Status>,
    chat_log: Arc<ChatLog>,
    delta: DeltaStream,
    // Approvals / sub-agents / slash commands aren't surfaced by a per-turn provider yet — empty
    // channels for interface parity with `StreamJsonSession`.
    approval_tx: broadcast::Sender<ToolApproval>,
    resolved_tx: broadcast::Sender<String>,
    subagents_rx: watch::Receiver<Vec<SubAgent>>,
    commands_rx: watch::Receiver<Vec<SlashCommand>>,
    context_tx: Arc<watch::Sender<Option<u32>>>,
    context_rx: watch::Receiver<Option<u32>>,
}

impl ExecChatSession {
    /// Sets up the session (no process yet — one runs per turn). `program`/`cwd`/`env` mirror the
    /// terminal launch; `seed` is the prior transcript; `resume_id` is the provider's conversation id.
    #[allow(clippy::too_many_arguments)]
    pub fn spawn(
        provider: &'static dyn Provider,
        program: &str,
        cwd: &str,
        env: Option<&[(String, String)]>,
        seed: Vec<ChatEvent>,
        resume_id: Option<String>,
        permission_mode: PermissionMode,
        model: Option<String>,
        effort: Option<String>,
    ) -> anyhow::Result<Self> {
        let (status_tx, status_rx) = watch::channel(Status::Idle);
        let (approval_tx, _) = broadcast::channel(CHAT_CAPACITY);
        let (resolved_tx, _) = broadcast::channel(CHAT_CAPACITY);
        let (_subagents_tx, subagents_rx) = watch::channel(Vec::new());
        let (_commands_tx, commands_rx) = watch::channel(Vec::new());
        let (context_tx, context_rx) = watch::channel(None);

        Ok(Self {
            provider,
            program: program.to_string(),
            cwd: cwd.to_string(),
            env: env.map(<[_]>::to_vec),
            resume_tx: Arc::new(watch::channel(resume_id.clone()).0),
            resume_id: Arc::new(Mutex::new(resume_id)),
            model: Arc::new(Mutex::new((model, effort))),
            permission_mode: Arc::new(Mutex::new(permission_mode)),
            child: Arc::new(tokio::sync::Mutex::new(None)),
            turn: Arc::new(tokio::sync::Mutex::new(())),
            status_tx: Arc::new(status_tx),
            status_rx,
            chat_log: Arc::new(ChatLog::new(seed)),
            delta: DeltaStream::new(CHAT_CAPACITY),
            approval_tx,
            resolved_tx,
            subagents_rx,
            commands_rx,
            context_tx: Arc::new(context_tx),
            context_rx,
        })
    }

    /// Runs one turn: records the prompt, spawns the provider's per-turn command, and pumps its output
    /// through `parse_chat_frame` until it exits. One sent while another runs waits for it to end,
    /// and only then shows in the chat, after what that one said. `files` are ignored for now (no
    /// attachment path yet).
    pub async fn send_turn(&self, text: &str, _files: &[ChatFile]) {
        let _turn = self.turn.lock().await;
        let user = ChatEvent::User {
            text: text.to_string(),
            files: Vec::new(),
        };
        self.chat_log.push(user);
        let _ = self.status_tx.send(Status::Thinking);

        let (model, effort) = self.model.lock().unwrap().clone();
        let resume = self.resume_id.lock().unwrap().clone();
        let mode = self.permission_mode.lock().map(|m| *m).unwrap_or_default();
        let Some(args) = self.provider.chat_turn_command(
            text,
            resume.as_deref(),
            model.as_deref(),
            effort.as_deref(),
            mode,
        ) else {
            let _ = self.status_tx.send(Status::Idle);
            return;
        };

        let mut cmd = Command::new(&self.program);
        cmd.args(&args)
            .current_dir(&self.cwd)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::inherit())
            .kill_on_drop(true);
        for key in crate::system::DAEMON_ONLY {
            cmd.env_remove(key);
        }
        if let Some(env) = &self.env {
            cmd.env_clear();
            for (key, value) in env {
                cmd.env(key, value);
            }
        }

        let mut child = match cmd.spawn() {
            Ok(child) => child,
            Err(error) => {
                self.chat_log.push(ChatEvent::Notice {
                    text: format!("Couldn't start {}: {error}", self.program),
                });
                let _ = self.status_tx.send(Status::Idle);
                return;
            }
        };
        let Some(stdout) = child.stdout.take() else {
            let _ = self.status_tx.send(Status::Idle);
            return;
        };
        *self.child.lock().await = Some(child);

        let mut lines = BufReader::new(stdout).lines();
        while let Ok(Some(line)) = lines.next_line().await {
            let read = self.provider.read_chat_line(&line);
            if let Some(update) = read.context {
                let _ = self.context_tx.send(update);
            }
            self.apply(read.frame);
        }
        // The process exited: the turn is over. A `turn.completed` has usually said so already; this
        // covers a crash or an interrupt that closed stdout, without saying it twice (an idle chat
        // is when its queue sends the next message).
        self.settle_idle();
        *self.child.lock().await = None;
    }

    /// Idle, unless it already is.
    fn settle_idle(&self) {
        self.status_tx.send_if_modified(|status| {
            let changed = *status != Status::Idle;
            *status = Status::Idle;
            changed
        });
    }

    /// Maps one parsed frame onto the channels.
    fn apply(&self, frame: ChatFrame) {
        match frame {
            ChatFrame::Events(events) => {
                // The complete frame commits the message; drop the streaming stand-in.
                self.delta.reset();
                self.chat_log.extend(events);
            }
            ChatFrame::Delta(text) => {
                self.delta.append(&text);
            }
            ChatFrame::Status(Status::Idle) => {
                self.delta.reset();
                self.settle_idle();
            }
            ChatFrame::Status(status) => {
                let _ = self.status_tx.send(status);
            }
            ChatFrame::SessionId(id) => {
                *self.resume_id.lock().unwrap() = Some(id.clone());
                self.resume_tx.send_if_modified(|known| {
                    let changed = known.as_deref() != Some(id.as_str());
                    *known = Some(id);
                    changed
                });
            }
            // A per-turn provider surfaces no interactive approvals or command lists yet.
            ChatFrame::Approval(..)
            | ChatFrame::Withdrawn(_)
            | ChatFrame::Init { .. }
            | ChatFrame::Ignore => {}
        }
    }

    /// Kills the running turn (the composer's stop button) and settles to Idle.
    pub async fn interrupt(&self) {
        if let Some(child) = self.child.lock().await.as_mut() {
            let _ = child.start_kill();
        }
        let _ = self.status_tx.send(Status::Idle);
    }

    /// No interactive approvals in a per-turn provider (permission is a launch flag) — nothing to do.
    pub async fn respond_approval(&self, _request_id: &str, _allow: bool) {}

    /// Records the model + effort for the next turn's command.
    pub async fn set_model(&self, model: Option<&str>, effort: Option<&str>) {
        *self.model.lock().unwrap() = (model.map(str::to_string), effort.map(str::to_string));
    }

    /// Records the permission mode for the next turn.
    pub async fn set_permission_mode(&self, mode: PermissionMode) {
        *self.permission_mode.lock().unwrap() = mode;
    }

    /// A per-turn provider has no in-conversation slash commands — no-op.
    pub async fn run_command(&self, _command: &str) {}

    // ---- read side (mirrors StreamJsonSession) --------------------------------------------------

    pub fn status(&self) -> Status {
        *self.status_rx.borrow()
    }
    pub fn subscribe_status(&self) -> watch::Receiver<Status> {
        self.status_rx.clone()
    }
    /// The agent's own conversation id as it becomes known (the first turn's `thread.started`).
    pub fn subscribe_resume_id(&self) -> watch::Receiver<Option<String>> {
        self.resume_tx.subscribe()
    }
    /// The transcript, for viewers to follow.
    pub fn chat_log(&self) -> &Arc<ChatLog> {
        &self.chat_log
    }
    pub fn delta_attach(&self) -> (String, broadcast::Receiver<DeltaFrame>) {
        self.delta.attach()
    }
    pub fn subscribe_approval(&self) -> broadcast::Receiver<ToolApproval> {
        self.approval_tx.subscribe()
    }
    pub fn subscribe_resolved(&self) -> broadcast::Receiver<String> {
        self.resolved_tx.subscribe()
    }
    pub fn approval_snapshot(&self) -> Vec<ToolApproval> {
        Vec::new()
    }
    pub fn subagents(&self) -> Vec<SubAgent> {
        Vec::new()
    }
    pub fn subscribe_subagents(&self) -> watch::Receiver<Vec<SubAgent>> {
        self.subagents_rx.clone()
    }
    pub fn commands(&self) -> Vec<SlashCommand> {
        Vec::new()
    }
    pub fn subscribe_commands(&self) -> watch::Receiver<Vec<SlashCommand>> {
        self.commands_rx.clone()
    }
    pub fn context_tokens(&self) -> Option<u32> {
        *self.context_rx.borrow()
    }
    pub fn subscribe_context(&self) -> watch::Receiver<Option<u32>> {
        self.context_rx.clone()
    }

    /// Kills any in-flight turn (best-effort; the process is also `kill_on_drop`).
    pub fn shutdown(&self) {
        if let Ok(mut guard) = self.child.try_lock()
            && let Some(child) = guard.as_mut()
        {
            let _ = child.start_kill();
        }
    }
}

impl Drop for ExecChatSession {
    fn drop(&mut self) {
        self.shutdown();
    }
}

#[cfg(all(test, unix))]
mod tests {
    use std::os::unix::fs::PermissionsExt;
    use std::sync::Arc;
    use std::time::Duration;

    use soromi_protocol::{ChatEvent, PermissionMode, Status};

    use super::ExecChatSession;

    /// A stand-in for `codex exec`: it answers its prompt (the last argument) after a while, says
    /// the turn is done, and exits a moment later, as Codex does.
    const FAKE_CODEX: &str = r#"#!/bin/sh
for last; do :; done
echo '{"type":"thread.started","thread_id":"t1"}'
echo '{"type":"turn.started"}'
sleep 0.4
printf '{"type":"item.completed","item":{"id":"i","type":"agent_message","text":"answer to %s"}}\n' "$last"
echo '{"type":"turn.completed","usage":{"input_tokens":5}}'
sleep 0.2
"#;

    #[tokio::test]
    async fn a_message_sent_mid_turn_waits_for_it_and_neither_is_cut_short() {
        let dir = tempfile::tempdir().unwrap();
        let program = dir.path().join("codex");
        std::fs::write(&program, FAKE_CODEX).unwrap();
        std::fs::set_permissions(&program, std::fs::Permissions::from_mode(0o755)).unwrap();
        let chat = Arc::new(
            ExecChatSession::spawn(
                crate::providers::provider("codex").unwrap(),
                &program.to_string_lossy(),
                &dir.path().to_string_lossy(),
                None,
                Vec::new(),
                None,
                PermissionMode::Default,
                None,
                None,
            )
            .unwrap(),
        );

        let first = tokio::spawn({
            let chat = chat.clone();
            async move { chat.send_turn("first", &[]).await }
        });
        tokio::time::sleep(Duration::from_millis(150)).await;
        let second = tokio::spawn({
            let chat = chat.clone();
            async move { chat.send_turn("second", &[]).await }
        });
        tokio::time::timeout(Duration::from_secs(10), async {
            first.await.unwrap();
            second.await.unwrap();
        })
        .await
        .expect("both turns end");

        let said: Vec<String> = chat
            .chat_log()
            .snapshot()
            .into_iter()
            .filter_map(|event| match event {
                ChatEvent::User { text, .. } => Some(format!("you: {text}")),
                ChatEvent::Assistant { text } => Some(format!("codex: {text}")),
                _ => None,
            })
            .collect();
        assert_eq!(
            said,
            [
                "you: first",
                "codex: answer to first",
                "you: second",
                "codex: answer to second",
            ]
        );
        assert_eq!(chat.status(), Status::Idle);
    }

    #[tokio::test]
    async fn a_turn_says_it_is_idle_once_not_again_when_its_process_exits() {
        let dir = tempfile::tempdir().unwrap();
        let program = dir.path().join("codex");
        std::fs::write(&program, FAKE_CODEX).unwrap();
        std::fs::set_permissions(&program, std::fs::Permissions::from_mode(0o755)).unwrap();
        let chat = ExecChatSession::spawn(
            crate::providers::provider("codex").unwrap(),
            &program.to_string_lossy(),
            &dir.path().to_string_lossy(),
            None,
            Vec::new(),
            None,
            PermissionMode::Default,
            None,
            None,
        )
        .unwrap();
        let mut status = chat.subscribe_status();
        status.borrow_and_update();

        let watching = tokio::spawn(async move {
            let mut idles = 0;
            while status.changed().await.is_ok() {
                if *status.borrow_and_update() == Status::Idle {
                    idles += 1;
                }
            }
            idles
        });
        chat.send_turn("one", &[]).await;
        drop(chat);
        let idles = tokio::time::timeout(Duration::from_secs(5), watching)
            .await
            .expect("the session goes")
            .unwrap();
        assert_eq!(idles, 1);
    }

    #[tokio::test]
    async fn a_turn_stopped_by_an_error_says_why_once() {
        const FAILING: &str = r#"#!/bin/sh
echo '{"type":"thread.started","thread_id":"t1"}'
echo '{"type":"turn.started"}'
echo '{"type":"error","message":"You have hit your usage limit."}'
echo '{"type":"turn.failed","error":{"message":"You have hit your usage limit."}}'
"#;
        let dir = tempfile::tempdir().unwrap();
        let program = dir.path().join("codex");
        std::fs::write(&program, FAILING).unwrap();
        std::fs::set_permissions(&program, std::fs::Permissions::from_mode(0o755)).unwrap();
        let chat = ExecChatSession::spawn(
            crate::providers::provider("codex").unwrap(),
            &program.to_string_lossy(),
            &dir.path().to_string_lossy(),
            None,
            Vec::new(),
            None,
            PermissionMode::Default,
            None,
            None,
        )
        .unwrap();
        chat.send_turn("go on", &[]).await;

        let errors: Vec<String> = chat
            .chat_log()
            .snapshot()
            .into_iter()
            .filter_map(|event| match event {
                ChatEvent::Error { text } => Some(text),
                _ => None,
            })
            .collect();
        assert_eq!(errors, ["You have hit your usage limit."]);
        assert_eq!(chat.status(), Status::Idle);
    }
}
