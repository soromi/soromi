use std::io;
use std::path::{Path, PathBuf};

use soromi_protocol::{AgentUsage, PermissionMode, ProviderModels, Status};

use super::sign_in::{self, SignInPrompt};
use super::{ChatFrame, Provider, UsageAuthState};

mod chat;
mod hooks;
mod mcp;
mod models;
mod saved_model;
mod status;
mod transcript;
mod usage;

/// OpenAI's Codex CLI.
pub struct Codex;

impl Provider for Codex {
    fn key(&self) -> &'static str {
        "codex"
    }

    // At the computer, its browser sign-in hands back to a server it runs here. From anywhere else,
    // its device flow: a page and a one-time code to enter there, which it waits on by itself.
    fn sign_in_args(&self, here: bool) -> Option<Vec<&'static str>> {
        Some(if here {
            vec!["login"]
        } else {
            vec!["login", "--device-auth"]
        })
    }

    // "Logged in using ChatGPT", exit 0; "Not logged in", exit 1.
    fn sign_in_check_args(&self) -> Option<Vec<&'static str>> {
        Some(vec!["login", "status"])
    }

    fn sign_in_prompt(&self, output: &str, here: bool) -> Option<SignInPrompt> {
        if here {
            return Some(SignInPrompt {
                url: sign_in::link_after(output, "authenticate:")?,
                code: None,
                paste: false,
                opened: true,
            });
        }
        Some(SignInPrompt {
            url: sign_in::link_after(output, "Open this link")?,
            code: Some(sign_in::line_after(output, "one-time code")?),
            paste: false,
            opened: false,
        })
    }

    fn model_catalog(&self) -> Option<ProviderModels> {
        // Codex applies the model per turn via `-m <slug>`; `None` (the GUI's "Default") names none,
        // so Codex starts with the account's own default (`model` in its config.toml), else its
        // built-in one. 272k is Codex's real default `context_window` for these
        // models (max_context_window 872k is the opt-in extended context); it sizes the meter.
        const CODEX_CONTEXT: u32 = 272_000;
        Some(ProviderModels {
            // Codex keeps its conversations in databases of its own as well as in files, so one
            // can't be handed to another account's: a moved chat starts a new conversation.
            carries_conversation: false,
            listed_by: None,
            refreshed_at: None,
            models: vec![
                super::model_option(
                    None,
                    "Default",
                    "GPT-6 Astra · newest, most capable",
                    true,
                    CODEX_CONTEXT,
                ),
                super::model_option(
                    Some("gpt-5.6-terra"),
                    "GPT-5.6 Terra",
                    "High capability",
                    true,
                    CODEX_CONTEXT,
                ),
                super::model_option(
                    Some("gpt-5.6-luna"),
                    "GPT-5.6 Luna",
                    "Faster, lighter",
                    true,
                    CODEX_CONTEXT,
                ),
            ],
            effort_levels: ["low", "medium", "high", "xhigh"]
                .map(String::from)
                .to_vec(),
            effort_labels: super::effort_labels(&[
                ("low", "Low"),
                ("medium", "Medium"),
                ("high", "High"),
                ("xhigh", "X-High"),
            ]),
            default_effort: "high".to_string(),
        })
    }

    fn models_probe(&self) -> Option<super::ModelsProbe> {
        Some(models::PROBE)
    }

    fn config_env_var(&self) -> &'static str {
        "CODEX_HOME"
    }

    fn mcp(&self) -> Option<&'static dyn crate::integrations::McpConfig> {
        Some(&mcp::CodexMcp)
    }

    fn saved_model(&self) -> Option<&'static dyn super::SavedModel> {
        Some(&saved_model::CodexSavedModel)
    }

    fn default_config_dir(&self) -> &'static str {
        ".codex"
    }

    // Codex's presence of `auth.json` is enough (no account key to check).
    fn credential_file(&self) -> &'static str {
        "auth.json"
    }

    // Codex has no add-dir or per-session system-prompt flag, so those stay `None` (defaults).

    fn apply_resume(&self, args: &mut Vec<String>, resume_id: &str) {
        // Codex resumes with a leading `resume <id>` subcommand, prepended to its launch args.
        args.insert(0, resume_id.to_string());
        args.insert(0, "resume".to_string());
    }

    fn skill_dirs(&self) -> Option<(&'static str, &'static str)> {
        Some((".codex", "prompts"))
    }

    // Codex files a conversation by its id, not by the folder it was had in: `cwd` only matters
    // to which conversations a folder lists.
    fn transcript_path(&self, config_dir: &Path, _cwd: &str, id: &str) -> Option<PathBuf> {
        transcript::find(config_dir, id)
    }

    fn conversations(&self, config_dir: &Path, cwd: &str) -> Vec<super::Conversation> {
        transcript::list(config_dir, cwd)
    }

    fn conversation(&self, config_dir: &Path, cwd: &str, id: &str) -> Option<super::Conversation> {
        transcript::conversation(config_dir, cwd, id)
    }

    fn conversation_mentions(&self, path: &Path, query: &regex::bytes::Regex) -> bool {
        transcript::mentions(path, query)
    }

    fn parse_transcript_line(&self, line: &str) -> Vec<soromi_protocol::ChatEvent> {
        transcript::parse_line(line)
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

    // Codex's headless chat runs one `codex exec` process per turn (unlike Claude's single persistent
    // stream-json process). All of its parsing + command-building lives in `chat`.
    fn chat_is_per_turn(&self) -> bool {
        true
    }

    fn chat_turn_command(
        &self,
        prompt: &str,
        resume_id: Option<&str>,
        model: Option<&str>,
        effort: Option<&str>,
        permission: PermissionMode,
    ) -> Option<Vec<String>> {
        Some(chat::turn_command(
            prompt, resume_id, model, effort, permission,
        ))
    }

    fn parse_chat_frame(&self, line: &str) -> ChatFrame {
        chat::parse_chat_frame(line)
    }

    fn context_tokens(&self, line: &str) -> Option<Option<u32>> {
        chat::context_tokens(line)
    }

    fn read_chat_line(&self, line: &str) -> super::ChatLine {
        match serde_json::from_str::<serde_json::Value>(line) {
            Ok(value) => super::ChatLine {
                context: chat::context_tokens_of(&value),
                tasks: Vec::new(),
                frame: chat::frame_of(&value),
            },
            Err(_) => super::ChatLine {
                context: None,
                tasks: Vec::new(),
                frame: ChatFrame::Ignore,
            },
        }
    }

    // Codex writes a "rollout" JSONL transcript, but its schema differs from Claude's and Soromi
    // does not yet capture Codex's transcript path (the notify bridge reports only the session id).
    // So `parse_transcript_line` stays the default (no events) until both are wired; the seam is
    // ready for it. Codex still gets live status from `parse_status` + its notify hooks.
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn away_from_the_computer_its_sign_in_is_a_page_and_a_code() {
        let output = "Follow these steps to sign in with ChatGPT using device code authorization:\n\n1. Open this link in your browser and sign in to your account\n   https://auth.openai.com/codex/device\n\n2. Enter this one-time code (expires in 15 minutes)\n   9FWZ-KWIMR\n\nContinue only if you started this login in Codex.\n";

        assert_eq!(
            Codex.sign_in_args(false),
            Some(vec!["login", "--device-auth"])
        );
        let prompt = Codex.sign_in_prompt(output, false).expect("a prompt");
        assert_eq!(prompt.url, "https://auth.openai.com/codex/device");
        assert_eq!(prompt.code.as_deref(), Some("9FWZ-KWIMR"));
        assert!(!prompt.paste && !prompt.opened);
    }

    #[test]
    fn at_the_computer_its_sign_in_opens_the_browser() {
        let output = "Starting local login server on http://localhost:1455.\nIf your browser did not open, navigate to this URL to authenticate:\n\nhttps://auth.openai.com/oauth/authorize?response_type=code&state=s\n\nOn a remote or headless machine? Use `codex login --device-auth` instead.\n";

        assert_eq!(Codex.sign_in_args(true), Some(vec!["login"]));
        let prompt = Codex.sign_in_prompt(output, true).expect("a prompt");
        assert_eq!(
            prompt.url,
            "https://auth.openai.com/oauth/authorize?response_type=code&state=s"
        );
        assert!(prompt.opened && !prompt.paste);
    }

    #[test]
    fn is_logged_in_by_file_presence() {
        let dir = tempdir().unwrap();
        assert!(!Codex.is_logged_in(dir.path()));
        std::fs::write(dir.path().join("auth.json"), "{}").unwrap();
        assert!(Codex.is_logged_in(dir.path()));
    }

    #[test]
    fn cannot_pin_a_caller_chosen_session_id() {
        // Codex only issues its own ids, so Soromi's `session.id` must never be resumed — the launch
        // logic gates on this so a fresh tab starts clean instead of `codex resume <soromi-uuid>`.
        assert!(!Codex.can_pin_session_id());
    }

    #[test]
    fn resume_prepends_the_resume_subcommand() {
        let mut args = vec!["--model".to_string(), "gpt-5".to_string()];
        Codex.apply_resume(&mut args, "real-codex-id");
        assert_eq!(args, ["resume", "real-codex-id", "--model", "gpt-5"]);
    }
}
