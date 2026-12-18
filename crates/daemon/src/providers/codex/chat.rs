//! Codex's headless-chat logic, kept entirely in the provider: how to build each turn's `codex exec`
//! command, and how to parse its `--json` events into the daemon's provider-agnostic [`ChatFrame`].
//! Codex runs one process per turn (`codex exec [resume <thread>] "<prompt>" --json`), emitting:
//!   {"type":"thread.started","thread_id":"…"}   {"type":"turn.started"}
//!   {"type":"item.completed","item":{…}}          {"type":"turn.completed","usage":{…}}

use serde_json::Value;
use soromi_protocol::{ChatEvent, PermissionMode, Status, ToolKind};

use crate::providers::ChatFrame;

/// The `codex exec` args for one turn: resume the thread when we have one, ask for JSON events, map
/// the permission mode to a sandbox, pass the model/effort, then the prompt.
pub fn turn_command(
    prompt: &str,
    resume_id: Option<&str>,
    model: Option<&str>,
    effort: Option<&str>,
    permission: PermissionMode,
) -> Vec<String> {
    let mut args = vec!["exec".to_string()];
    if let Some(id) = resume_id {
        args.push("resume".to_string());
        args.push(id.to_string());
    }
    args.push("--json".to_string());
    args.push("--skip-git-repo-check".to_string());
    // `exec` is non-interactive, so permission is a launch flag: Bypass runs unsandboxed; anything
    // else gets workspace-write (edits within the folder, no prompting).
    match permission {
        PermissionMode::BypassPermissions => {
            args.push("--dangerously-bypass-approvals-and-sandbox".to_string());
        }
        // As a config override, not `--sandbox`: `exec resume` takes no `--sandbox` flag, so a
        // resumed turn given one is refused, while `-c` is taken by both `exec` and `exec resume`.
        _ => {
            args.push("-c".to_string());
            args.push("sandbox_mode=\"workspace-write\"".to_string());
        }
    }
    // With no model chosen (the GUI's "Default"), none is named: Codex starts with the account's
    // own default (`model` in its config.toml), else its built-in one.
    if let Some(model) = model {
        args.push("-m".to_string());
        args.push(model.to_string());
    }
    if let Some(effort) = effort {
        args.push("-c".to_string());
        args.push(format!("model_reasoning_effort=\"{effort}\""));
    }
    args.push(prompt.to_string());
    args
}

/// Parses one `codex exec --json` event line into a [`ChatFrame`].
pub fn parse_chat_frame(line: &str) -> ChatFrame {
    match serde_json::from_str::<Value>(line) {
        Ok(value) => frame_of(&value),
        Err(_) => ChatFrame::Ignore,
    }
}

/// [`parse_chat_frame`], of an event already read.
pub fn frame_of(value: &Value) -> ChatFrame {
    match value.get("type").and_then(Value::as_str) {
        // The thread id is Codex's conversation id — capture it so later turns `resume` it.
        Some("thread.started") => value
            .get("thread_id")
            .and_then(Value::as_str)
            .map(|id| ChatFrame::SessionId(id.to_string()))
            .unwrap_or(ChatFrame::Ignore),
        Some("turn.started") => ChatFrame::Status(Status::Thinking),
        Some("item.completed") => item_event(value.get("item"))
            .map(|event| ChatFrame::Events(vec![event]))
            .unwrap_or(ChatFrame::Ignore),
        // A turn that failed (a usage limit, a request that failed) is said in an `error`, then
        // ended by a `turn.failed` carrying the same message: the first is shown, the second only
        // ends the turn, as `turn.completed` does.
        Some("turn.completed" | "turn.failed") => ChatFrame::Status(Status::Idle),
        Some("error") => error_text(value)
            .map(|text| ChatFrame::Events(vec![ChatEvent::Error { text }]))
            .unwrap_or(ChatFrame::Ignore),
        _ => ChatFrame::Ignore,
    }
}

/// The message of an `error` event.
fn error_text(value: &Value) -> Option<String> {
    value
        .get("message")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|text| !text.is_empty())
        .map(str::to_string)
}

/// The turn's context size from a `turn.completed` frame (input + cached tokens), for the meter.
pub fn context_tokens(line: &str) -> Option<Option<u32>> {
    context_tokens_of(&serde_json::from_str(line).ok()?)
}

/// [`context_tokens`], of an event already read.
pub fn context_tokens_of(value: &Value) -> Option<Option<u32>> {
    if value.get("type").and_then(Value::as_str) != Some("turn.completed") {
        return None;
    }
    let usage = value.get("usage")?;
    let field = |key: &str| usage.get(key).and_then(Value::as_u64).unwrap_or(0);
    let total = field("input_tokens") + field("cached_input_tokens");
    (total > 0).then_some(Some(total as u32))
}

/// A completed Codex item -> a chat event: `agent_message` is assistant prose, `reasoning` a thinking
/// block, command/patch items render as tool cards. Unknown item types are skipped.
fn item_event(item: Option<&Value>) -> Option<ChatEvent> {
    let item = item?;
    let id = item
        .get("id")
        .and_then(Value::as_str)
        .unwrap_or("item")
        .to_string();
    match item.get("type").and_then(Value::as_str)? {
        "agent_message" => non_empty(item.get("text")).map(|text| ChatEvent::Assistant { text }),
        "reasoning" => non_empty(item.get("text")).map(|text| ChatEvent::Thinking { text }),
        "command_execution" => Some(ChatEvent::Tool {
            id,
            name: "shell".to_string(),
            path: None,
            body: non_empty(item.get("command")),
            tool_kind: ToolKind::Run,
        }),
        "web_search" => Some(ChatEvent::Tool {
            id,
            name: "web search".to_string(),
            path: None,
            body: non_empty(item.get("query")),
            tool_kind: ToolKind::Search,
        }),
        "mcp_tool_call" => {
            let part = |key: &str| item.get(key).and_then(Value::as_str).unwrap_or_default();
            Some(ChatEvent::Tool {
                id,
                name: [part("server"), part("tool")]
                    .into_iter()
                    .filter(|part| !part.is_empty())
                    .collect::<Vec<_>>()
                    .join(" · "),
                path: None,
                body: None,
                tool_kind: ToolKind::Other,
            })
        }
        // A problem Codex worked past (it says so, and goes on).
        "error" => non_empty(item.get("message")).map(|text| ChatEvent::Error { text }),
        "file_change" | "patch" => Some(ChatEvent::Tool {
            id,
            name: "edit".to_string(),
            path: item.get("path").and_then(Value::as_str).map(str::to_string),
            body: None,
            tool_kind: ToolKind::Edit,
        }),
        _ => None,
    }
}

fn non_empty(value: Option<&Value>) -> Option<String> {
    value
        .and_then(Value::as_str)
        .map(str::to_string)
        .filter(|s| !s.trim().is_empty())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn thread_started_captures_the_session_id() {
        let frame = parse_chat_frame(r#"{"type":"thread.started","thread_id":"abc-123"}"#);
        assert!(matches!(frame, ChatFrame::SessionId(id) if id == "abc-123"));
    }

    #[test]
    fn agent_message_item_is_assistant_prose() {
        let line =
            r#"{"type":"item.completed","item":{"id":"i0","type":"agent_message","text":"pong"}}"#;
        match parse_chat_frame(line) {
            ChatFrame::Events(events) => {
                assert_eq!(
                    events,
                    vec![ChatEvent::Assistant {
                        text: "pong".into()
                    }]
                )
            }
            _ => panic!("expected an assistant event"),
        }
    }

    #[test]
    fn turn_lifecycle_maps_to_status() {
        assert!(matches!(
            parse_chat_frame(r#"{"type":"turn.started"}"#),
            ChatFrame::Status(Status::Thinking)
        ));
        assert!(matches!(
            parse_chat_frame(r#"{"type":"turn.completed","usage":{}}"#),
            ChatFrame::Status(Status::Idle)
        ));
    }

    #[test]
    fn turn_command_resumes_and_carries_the_prompt() {
        let args = turn_command(
            "hi",
            Some("t1"),
            Some("gpt-5"),
            None,
            PermissionMode::Default,
        );
        assert_eq!(args[0], "exec");
        assert_eq!(&args[1..3], ["resume", "t1"]);
        assert!(args.contains(&"--json".to_string()));
        assert_eq!(args.last().unwrap(), "hi");
    }

    #[test]
    fn a_resumed_turn_sets_the_sandbox_through_config() {
        // `codex exec resume` has no `--sandbox` flag: the sandbox goes in as a config override,
        // which both a fresh and a resumed turn accept.
        for resume_id in [None, Some("t1")] {
            let args = turn_command("hi", resume_id, None, None, PermissionMode::Default);
            assert!(!args.contains(&"--sandbox".to_string()));
            assert!(
                args.windows(2)
                    .any(|w| w == ["-c", "sandbox_mode=\"workspace-write\""])
            );
        }
        let bypass = turn_command(
            "hi",
            Some("t1"),
            None,
            None,
            PermissionMode::BypassPermissions,
        );
        assert!(bypass.contains(&"--dangerously-bypass-approvals-and-sandbox".to_string()));
        assert!(!bypass.iter().any(|arg| arg.starts_with("sandbox_mode")));
    }

    #[test]
    fn what_ended_a_turn_and_searches_reach_the_chat() {
        let events = |line: &str| match parse_chat_frame(line) {
            ChatFrame::Events(events) => events,
            _ => Vec::new(),
        };
        let limit = "You've hit your usage limit. Try again at 3:35 AM.";
        assert_eq!(
            events(&format!(r#"{{"type":"error","message":"{limit}"}}"#)),
            [ChatEvent::Error { text: limit.into() }]
        );
        // The same message again, ending the turn: it ends it, and is not said twice.
        assert!(matches!(
            parse_chat_frame(&format!(
                r#"{{"type":"turn.failed","error":{{"message":"{limit}"}}}}"#
            )),
            ChatFrame::Status(Status::Idle)
        ));
        assert!(events(r#"{"type":"error","message":"  "}"#).is_empty());

        let search = events(
            r#"{"type":"item.completed","item":{"id":"s1","type":"web_search","query":"slack socket mode"}}"#,
        );
        assert!(matches!(
            &search[..],
            [ChatEvent::Tool { name, body: Some(query), tool_kind: ToolKind::Search, .. }]
                if name == "web search" && query == "slack socket mode"
        ));
        let mcp = events(
            r#"{"type":"item.completed","item":{"id":"m1","type":"mcp_tool_call","server":"linear","tool":"list_issues","status":"completed"}}"#,
        );
        assert!(
            matches!(&mcp[..], [ChatEvent::Tool { name, .. }] if name == "linear · list_issues")
        );
    }
}
