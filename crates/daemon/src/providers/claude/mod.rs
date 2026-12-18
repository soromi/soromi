use std::io;
use std::path::{Path, PathBuf};

use serde_json::Value;
use soromi_protocol::{
    AgentUsage, ChatEvent, ChatFile, PermissionMode, ProviderModels, SlashCommand, Status,
};

use super::sign_in::{self, SignInPrompt};
use super::{Provider, UsageAuthState};

mod agents;
mod chat;
mod commands;
mod conversations;
mod elicitation;
mod hooks;
mod mcp;
mod models;
mod saved_model;
mod status;
mod tasks;
mod transcript;
mod usage;

/// Anthropic's Claude Code.
pub struct Claude;

impl Provider for Claude {
    fn key(&self) -> &'static str {
        "claude"
    }

    fn config_env_var(&self) -> &'static str {
        "CLAUDE_CONFIG_DIR"
    }

    // `~/.claude.json`, beside its config dir rather than in it.
    fn default_credential_dir(&self) -> &'static str {
        ""
    }

    fn mcp(&self) -> Option<&'static dyn crate::integrations::McpConfig> {
        Some(&mcp::ClaudeMcp)
    }

    fn saved_model(&self) -> Option<&'static dyn super::SavedModel> {
        Some(&saved_model::ClaudeSavedModel)
    }

    fn default_config_dir(&self) -> &'static str {
        ".claude"
    }

    // Claude keeps the token in the keychain; `.claude.json` gains an `oauthAccount` on login.
    fn credential_file(&self) -> &'static str {
        ".claude.json"
    }

    fn credential_key(&self) -> Option<&'static str> {
        Some("oauthAccount")
    }

    fn sign_in_args(&self, _here: bool) -> Option<Vec<&'static str>> {
        Some(vec!["auth", "login"])
    }

    // Exits 1 with `"loggedIn": false` once the login has expired past refreshing.
    fn sign_in_check_args(&self) -> Option<Vec<&'static str>> {
        Some(vec!["auth", "status", "--json"])
    }

    // It opens the browser (when it may) on a page that hands back to it here, and prints a second
    // link, to a page that ends with a code to paste back: the one that works from anywhere.
    fn sign_in_prompt(&self, output: &str, here: bool) -> Option<SignInPrompt> {
        Some(SignInPrompt {
            url: sign_in::link_after(output, "visit:")?,
            code: None,
            paste: true,
            opened: here,
        })
    }

    fn add_dir_flag(&self) -> Option<&'static str> {
        Some("--add-dir")
    }

    fn system_prompt_flag(&self) -> Option<&'static str> {
        Some("--append-system-prompt")
    }

    fn apply_resume(&self, args: &mut Vec<String>, resume_id: &str) {
        // Claude resumes with a `--resume <id>` flag appended to its launch args.
        args.push("--resume".to_string());
        args.push(resume_id.to_string());
    }

    fn apply_session_id(&self, args: &mut Vec<String>, id: &str) {
        // Start a fresh conversation with a caller-chosen id (must be a valid UUID - Soromi's session
        // ids are). Lets us `--resume <id>` later from either backend without discovering the id.
        args.push("--session-id".to_string());
        args.push(id.to_string());
    }

    fn can_pin_session_id(&self) -> bool {
        // Claude pins the conversation to our `session.id` via `--session-id` above.
        true
    }

    fn headless_stream_json_args(&self) -> Option<Vec<String>> {
        // Non-interactive, bidirectional stream-json: we write user turns to stdin and read frames off
        // stdout. `--include-partial-messages` gives token deltas. `--permission-prompt-tool stdio`
        // (hidden flag) routes tool approvals over the stdio control channel: the CLI asks with a
        // `can_use_tool` control_request and we answer allow/deny — real permissions, no bypass. Safe
        // commands still auto-approve. `AskUserQuestion` (interactive multiple-choice) is disabled by
        // the CLI in print mode — if the agent tries it the turn dies with a `tool_use_error`, so we
        // disallow it up front and the model asks in prose instead.
        Some(
            [
                "-p",
                "--input-format",
                "stream-json",
                "--output-format",
                "stream-json",
                "--verbose",
                "--include-partial-messages",
                "--permission-prompt-tool",
                "stdio",
                "--disallowed-tools",
                "AskUserQuestion",
            ]
            .iter()
            .map(|s| s.to_string())
            .collect(),
        )
    }

    fn headless_env(&self) -> &'static [(&'static str, &'static str)] {
        // Claude Code leaves its claude.ai Artifact tools out of a headless session (`-p`) unless
        // this says otherwise, though a terminal session has them: without it, a chat tab can't
        // open a claude.ai artifact link the terminal reads.
        &[("CLAUDE_CODE_ARTIFACT", "1")]
    }

    fn resume_available(&self, config_dir: &Path, cwd: &str, resume_id: &str) -> bool {
        // Resumable iff the conversation file exists; absent means it was never persisted (or is
        // under a different cwd), so `--resume` would error.
        self.transcript_path(config_dir, cwd, resume_id)
            .is_some_and(|path| path.exists())
    }

    fn transcript_path(&self, config_dir: &Path, cwd: &str, id: &str) -> Option<PathBuf> {
        Some(project_dir(config_dir, cwd).join(format!("{id}.jsonl")))
    }

    fn models_probe(&self) -> Option<super::ModelsProbe> {
        Some(models::PROBE)
    }

    fn carry_conversation(
        &self,
        from: &Path,
        to: &Path,
        cwd: &str,
        id: &str,
        replace: bool,
    ) -> io::Result<bool> {
        conversations::carry_over(&project_dir(from, cwd), &project_dir(to, cwd), id, replace)
    }

    fn conversations(&self, config_dir: &Path, cwd: &str) -> Vec<super::Conversation> {
        conversations::list(&project_dir(config_dir, cwd))
    }

    fn conversation(&self, config_dir: &Path, cwd: &str, id: &str) -> Option<super::Conversation> {
        conversations::read(&project_dir(config_dir, cwd).join(format!("{id}.jsonl")))
    }

    fn conversation_mentions(&self, path: &Path, query: &regex::bytes::Regex) -> bool {
        conversations::mentions(path, query)
    }

    fn skill_dirs(&self) -> Option<(&'static str, &'static str)> {
        Some((".claude", "commands"))
    }

    fn install_hooks(&self, config_dir: &Path) -> io::Result<()> {
        hooks::install(config_dir)
    }

    fn usage_auth(&self, config_dir: &Path) -> UsageAuthState {
        usage::auth(config_dir)
    }

    fn parse_usage(&self, body: &[u8]) -> Option<AgentUsage> {
        usage::parse(body)
    }

    fn parse_status(&self, chunk: &str) -> Option<Status> {
        status::parse(chunk)
    }

    fn parse_transcript_line(&self, line: &str) -> Vec<ChatEvent> {
        transcript::parse_line(line)
    }

    fn transcript_entry_id<'a>(&self, line: &'a str) -> Option<&'a str> {
        transcript::entry_id(line)
    }

    fn agent_log_path(&self, transcript: &Path, agent: &str) -> Option<PathBuf> {
        agents::log_path(transcript, agent)
    }

    fn parse_agent_log_line(&self, line: &str) -> Vec<ChatEvent> {
        transcript::parse_agent_line(line)
    }

    fn task_signals(&self, line: &str) -> Vec<super::TaskSignal> {
        tasks::task_signals(line)
    }

    fn plan_approval_body(&self, tool_name: &str, input: &serde_json::Value) -> Option<String> {
        // Claude proposes a plan by asking to run `ExitPlanMode`; its `plan` input is the plan itself.
        (tool_name == "ExitPlanMode")
            .then(|| {
                input
                    .get("plan")
                    .and_then(|v| v.as_str())
                    .map(str::to_string)
            })
            .flatten()
    }

    fn model_catalog(&self) -> Option<ProviderModels> {
        const MILLION: u32 = 1_000_000;
        const STANDARD: u32 = 200_000;
        Some(ProviderModels {
            carries_conversation: true,
            listed_by: None,
            refreshed_at: None,
            models: vec![
                // `None` = no explicit model: the CLI starts with the account's own default (`model`
                // in its settings.json), else with its built-in one, Opus 5.5 at 1M context. The
                // description says the built-in one; the app names the account's when it has one.
                //
                // `fable`, `sonnet` and `haiku` are the CLI's own aliases: each runs the newest
                // model of its family that the installed CLI knows, so the version named in the
                // description is only what that was when this list was last brought up to date
                // (Claude Code 2.1.310: Fable 5.1, Sonnet 5.5, Haiku 5.5). Settings > Models asks
                // the installed CLI for its own list (`models::PROBE`), which is laid over this.
                super::model_option(
                    None,
                    "Default",
                    "Opus 5.5 with 1M context · newest, best for everyday & complex tasks",
                    true,
                    MILLION,
                ),
                super::model_option(
                    Some("claude-opus-5[1m]"),
                    "Opus 5",
                    "Opus 5 with 1M context · the prior default",
                    true,
                    MILLION,
                ),
                super::model_option(
                    Some("claude-opus-4-8[1m]"),
                    "Opus 4.8",
                    "Opus 4.8 with 1M context · the prior Opus generation",
                    true,
                    MILLION,
                ),
                // Fable's window is 1M by default: its alias needs no `[1m]` to get it.
                super::model_option(
                    Some("fable"),
                    "Fable",
                    "Fable 5.1 with 1M context · most capable for your hardest, longest-running tasks",
                    true,
                    MILLION,
                ),
                super::model_option(
                    Some("sonnet"),
                    "Sonnet",
                    "Sonnet 5.5 · efficient for routine tasks",
                    true,
                    STANDARD,
                ),
                super::model_option(
                    Some("haiku"),
                    "Haiku",
                    "Haiku 5.5 · fastest for quick answers",
                    true,
                    STANDARD,
                ),
            ],
            effort_levels: ["low", "medium", "high", "xhigh", "max"]
                .map(String::from)
                .to_vec(),
            effort_labels: super::effort_labels(&[
                ("low", "Low"),
                ("medium", "Medium"),
                ("high", "High"),
                ("xhigh", "X-High"),
                ("max", "Max"),
            ]),
            default_effort: "high".to_string(),
        })
    }

    fn model_controls(&self, model: Option<&str>, effort: Option<&str>) -> Vec<Value> {
        // Not `/model` and `/effort`: Claude saves those as the account's defaults for new
        // sessions. `set_model` changes this session's model (none: back to the account's default)
        // and `apply_flag_settings` its effort, in the session's own settings layer.
        let mut controls = vec![serde_json::json!({ "subtype": "set_model", "model": model })];
        if let Some(effort) = effort {
            controls.push(serde_json::json!({
                "subtype": "apply_flag_settings",
                "settings": { "effortLevel": effort },
            }));
        }
        controls
    }

    fn permission_flag(&self, mode: PermissionMode) -> Option<String> {
        // Claude's `--permission-mode` values (also the live `set_permission_mode` control arg).
        Some(mode.as_flag().to_string())
    }

    fn context_tokens(&self, line: &str) -> Option<Option<u32>> {
        chat::context_tokens(line)
    }

    fn parse_chat_frame(&self, line: &str) -> super::ChatFrame {
        chat::parse_chat_frame(self, line)
    }

    fn read_chat_line(&self, line: &str) -> super::ChatLine {
        match serde_json::from_str::<Value>(line) {
            Ok(value) => super::ChatLine {
                context: chat::context_tokens_of(&value),
                tasks: tasks::signals_of(&value),
                frame: chat::frame_of(self, &value),
            },
            Err(_) => super::ChatLine {
                context: None,
                tasks: Vec::new(),
                frame: super::ChatFrame::Ignore,
            },
        }
    }

    fn read_transcript_line(&self, line: &str) -> (Vec<ChatEvent>, Vec<super::TaskSignal>) {
        match serde_json::from_str::<Value>(line) {
            Ok(value) => (
                transcript::parse_value(&value, false),
                tasks::signals_of(&value),
            ),
            Err(_) => Default::default(),
        }
    }

    fn attachment_block(&self, file: &ChatFile) -> Option<Value> {
        Some(chat::attachment_block(file))
    }

    fn describe_command(&self, name: &str, cwd: &Path) -> Option<String> {
        commands::describe(name, cwd)
    }

    fn default_commands(&self, cwd: &Path) -> Vec<SlashCommand> {
        commands::defaults(cwd)
            .into_iter()
            .map(|name| SlashCommand {
                description: commands::describe(&name, cwd),
                name,
            })
            .collect()
    }
}

/// Where Claude keeps the conversations had in `cwd`: `<config>/projects/<cwd>/`, the folder's path
/// with every character that is not a letter or a digit made a `-`.
fn project_dir(config_dir: &Path, cwd: &str) -> PathBuf {
    let encoded: String = cwd
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect();
    config_dir.join("projects").join(encoded)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn switching_a_chat_s_model_leaves_the_account_s_default_alone() {
        // `/model` and `/effort` would be saved as the account's defaults; control requests aren't.
        let controls = Claude.model_controls(Some("fable"), Some("max"));
        assert_eq!(
            controls,
            [
                serde_json::json!({ "subtype": "set_model", "model": "fable" }),
                serde_json::json!({
                    "subtype": "apply_flag_settings",
                    "settings": { "effortLevel": "max" },
                }),
            ]
        );
        // "Default" goes back to whatever the account starts with.
        assert_eq!(
            Claude.model_controls(None, None),
            [serde_json::json!({ "subtype": "set_model", "model": null })]
        );
    }

    use tempfile::tempdir;

    #[test]
    fn its_sign_in_gives_the_link_that_ends_with_a_code() {
        let link = "https://claude.com/cai/oauth/authorize?code=true&redirect_uri=https%3A%2F%2Fplatform.claude.com%2Foauth%2Fcode%2Fcallback&state=s";
        let raw = format!(
            "Opening browser to sign in\u{2026}\r\nIf the browser didn't open, visit: \u{1b}]8;;{link}\u{1b}\\{link}\u{1b}]8;;\u{1b}\\\r\nPaste code here if prompted > "
        );
        let output = sign_in::terminal_text(&raw);

        let prompt = Claude.sign_in_prompt(&output, false).expect("a prompt");
        assert_eq!(prompt.url, link);
        assert!(prompt.paste);
        assert!(!prompt.opened);
        // At the computer, it opened the browser itself.
        assert!(Claude.sign_in_prompt(&output, true).unwrap().opened);
        // Nothing to say before the link is out.
        assert_eq!(
            Claude.sign_in_prompt("Opening browser to sign in", false),
            None
        );
    }

    #[test]
    fn resume_available_only_when_the_conversation_file_exists() {
        let dir = tempdir().unwrap();
        let cwd = "/Users/me/work/bookr/front_library";
        let id = "fab3dde6-38a9-4af8-b20d-d25814b8cf2c";

        // No file yet (an unused / never-saved conversation): not resumable.
        assert!(!Claude.resume_available(dir.path(), cwd, id));

        // Claude encodes the cwd by replacing every non-alphanumeric char with `-`.
        let project = dir
            .path()
            .join("projects")
            .join("-Users-me-work-bookr-front-library");
        std::fs::create_dir_all(&project).unwrap();
        std::fs::write(project.join(format!("{id}.jsonl")), "{}").unwrap();

        assert!(Claude.resume_available(dir.path(), cwd, id));
    }

    #[test]
    fn is_logged_in_checks_the_account_key() {
        let dir = tempdir().unwrap();
        let path = dir.path();

        assert!(!Claude.is_logged_in(path));
        std::fs::write(path.join(".claude.json"), r#"{ "numStartups": 3 }"#).unwrap();
        assert!(!Claude.is_logged_in(path));
        std::fs::write(
            path.join(".claude.json"),
            r#"{ "oauthAccount": { "emailAddress": "a@b.co" } }"#,
        )
        .unwrap();
        assert!(Claude.is_logged_in(path));
    }

    #[test]
    fn headless_args_request_bidirectional_stream_json() {
        let args = Claude
            .headless_stream_json_args()
            .expect("claude has a headless mode");
        // Non-interactive, stream-json both directions, with partial (streaming) messages.
        assert!(args.contains(&"-p".to_string()));
        assert!(
            args.windows(2)
                .any(|w| w == ["--input-format", "stream-json"])
        );
        assert!(
            args.windows(2)
                .any(|w| w == ["--output-format", "stream-json"])
        );
        assert!(args.contains(&"--include-partial-messages".to_string()));
    }
}
