//! Codex's own record of its conversations: a "rollout" file per conversation, kept by date under
//! `<CODEX_HOME>/sessions/YYYY/MM/DD/rollout-<time>-<id>.jsonl` (and `archived_sessions/` once it
//! is archived). Its first line (`session_meta`) says which folder the conversation was had in;
//! the rest are what was said and done, one JSON object a line. Names Codex gave its conversations
//! are in `session_index.jsonl`, the latest last. Read so a chat Soromi restores shows what was
//! said before, and so a workspace can list the conversations it can pick up again.

use std::collections::HashMap;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::sync::{LazyLock, Mutex};
use std::time::SystemTime;

use serde_json::Value;
use soromi_protocol::{ChatEvent, ToolKind};

use crate::providers::Conversation;

/// How much of a conversation's name, or of a prompt, a list shows.
const TITLE_CHARS: usize = 120;
const PROMPT_CHARS: usize = 240;
/// The folders Codex keeps conversations in, under its home.
const FOLDERS: [&str; 2] = ["sessions", "archived_sessions"];

/// The file of conversation `id`, wherever Codex filed it.
pub fn find(config_dir: &Path, id: &str) -> Option<PathBuf> {
    // A conversation id is a UUID: anything else can't name one of these files.
    if id.is_empty() || !id.chars().all(|c| c.is_ascii_hexdigit() || c == '-') {
        return None;
    }
    let suffix = format!("-{id}.jsonl");
    rollouts(config_dir)
        .into_iter()
        .find(|path| file_name(path).is_some_and(|name| name.ends_with(&suffix)))
}

/// The conversations had in `cwd`, in no particular order.
pub fn list(config_dir: &Path, cwd: &str) -> Vec<Conversation> {
    let names = thread_names(config_dir);
    rollouts(config_dir)
        .iter()
        .filter_map(|path| read_once(path))
        .filter(|read| read.cwd == cwd)
        .map(|read| read.conversation(&names))
        .collect()
}

/// Conversation `id`, when it was had in `cwd`.
pub fn conversation(config_dir: &Path, cwd: &str, id: &str) -> Option<Conversation> {
    let read = read_once(&find(config_dir, id)?)?;
    (read.cwd == cwd).then(|| read.conversation(&thread_names(config_dir)))
}

/// Whether the prompts or replies of a conversation match `query` (not what its tools returned).
pub fn mentions(path: &Path, query: &regex::bytes::Regex) -> bool {
    let Ok(file) = std::fs::File::open(path) else {
        return false;
    };
    BufReader::new(file)
        .lines()
        .map_while(Result::ok)
        .any(|line| {
            parse_line(&line).iter().any(|event| match event {
                ChatEvent::User { text, .. } | ChatEvent::Assistant { text } => {
                    query.is_match(text.as_bytes())
                }
                _ => false,
            })
        })
}

/// One line of a rollout as chat events: what the person asked, what Codex answered, and the
/// commands it ran or the files it changed. What Codex was told behind the scenes (its
/// instructions, the folder it runs in) and its reasoning, which it keeps encrypted, are left out.
pub fn parse_line(line: &str) -> Vec<ChatEvent> {
    let Ok(value) = serde_json::from_str::<Value>(line) else {
        return Vec::new();
    };
    let Some(item) = value.get("payload") else {
        return Vec::new();
    };
    match (
        value.get("type").and_then(Value::as_str),
        item.get("type").and_then(Value::as_str),
    ) {
        (Some("response_item"), Some("message")) => message(item).into_iter().collect(),
        (
            Some("response_item"),
            Some("custom_tool_call" | "function_call" | "local_shell_call"),
        ) => tool(item).into_iter().collect(),
        (Some("response_item"), Some("web_search_call")) => vec![ChatEvent::Tool {
            id: item
                .get("id")
                .and_then(Value::as_str)
                .unwrap_or("search")
                .to_string(),
            name: "web search".to_string(),
            path: None,
            body: item
                .get("action")
                .and_then(|action| action.get("query"))
                .or_else(|| item.get("query"))
                .and_then(Value::as_str)
                .map(str::to_string),
            tool_kind: ToolKind::Search,
        }],
        // A turn that ended on an error (a usage limit, a failed request) says what it was.
        (Some("event_msg"), Some("task_complete")) => item
            .get("error")
            .and_then(|error| error.get("message"))
            .and_then(Value::as_str)
            .filter(|text| !text.trim().is_empty())
            .map(|text| ChatEvent::Error {
                text: text.trim().to_string(),
            })
            .into_iter()
            .collect(),
        _ => Vec::new(),
    }
}

/// A message the person wrote, or Codex's reply. The person's side also carries what Codex is
/// told of its surroundings, each in a tag of its own (`<environment_context>`): not theirs.
fn message(item: &Value) -> Option<ChatEvent> {
    let role = item.get("role").and_then(Value::as_str)?;
    let text: Vec<&str> = item
        .get("content")?
        .as_array()?
        .iter()
        .filter_map(|part| part.get("text").and_then(Value::as_str))
        .filter(|text| !text.trim().is_empty())
        .filter(|text| role != "user" || !text.trim_start().starts_with('<'))
        .collect();
    if text.is_empty() {
        return None;
    }
    let text = text.join("\n\n");
    match role {
        "user" => Some(ChatEvent::User {
            text,
            files: Vec::new(),
        }),
        "assistant" => Some(ChatEvent::Assistant { text }),
        _ => None,
    }
}

/// A command Codex ran, or a patch it applied.
fn tool(item: &Value) -> Option<ChatEvent> {
    let name = item.get("name").and_then(Value::as_str).unwrap_or_default();
    let id = item
        .get("call_id")
        .or_else(|| item.get("id"))
        .and_then(Value::as_str)
        .unwrap_or("call")
        .to_string();
    if name == "apply_patch" {
        let input = item
            .get("input")
            .and_then(Value::as_str)
            .unwrap_or_default();
        return Some(ChatEvent::Tool {
            id,
            name: "edit".to_string(),
            path: patched_path(input),
            body: None,
            tool_kind: ToolKind::Edit,
        });
    }
    Some(ChatEvent::Tool {
        id,
        name: "shell".to_string(),
        path: None,
        body: command_of(item),
        tool_kind: ToolKind::Run,
    })
}

/// The command a call runs, as well as it can be told: a `function_call` names it in its JSON
/// arguments (`cmd`, or `command` as words); Codex's `exec` tool takes a script that passes it
/// between backticks.
fn command_of(item: &Value) -> Option<String> {
    if let Some(arguments) = item.get("arguments").and_then(Value::as_str)
        && let Ok(arguments) = serde_json::from_str::<Value>(arguments)
    {
        if let Some(cmd) = arguments.get("cmd").and_then(Value::as_str) {
            return Some(cmd.to_string());
        }
        if let Some(words) = arguments.get("command").and_then(Value::as_array) {
            let words: Vec<&str> = words.iter().filter_map(Value::as_str).collect();
            return Some(words.join(" "));
        }
    }
    let input = item.get("input").and_then(Value::as_str)?;
    let quoted = input
        .split('`')
        .skip(1)
        .step_by(2)
        .filter(|part| !part.trim().is_empty())
        .last()
        .map(str::trim);
    Some(quoted.unwrap_or(input.trim()).to_string()).filter(|cmd| !cmd.is_empty())
}

/// The first file a patch touches (`*** Update File: src/a.rs`).
fn patched_path(patch: &str) -> Option<String> {
    patch.lines().find_map(|line| {
        ["*** Update File: ", "*** Add File: ", "*** Delete File: "]
            .iter()
            .find_map(|mark| line.strip_prefix(mark))
            .map(|path| path.trim().to_string())
    })
}

/// Every rollout file Codex kept.
fn rollouts(config_dir: &Path) -> Vec<PathBuf> {
    let mut found = Vec::new();
    for folder in FOLDERS {
        walk(&config_dir.join(folder), 0, &mut found);
    }
    found
}

fn walk(dir: &Path, depth: usize, found: &mut Vec<PathBuf>) {
    // Year, month and day: no deeper.
    if depth > 3 {
        return;
    }
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            walk(&path, depth + 1, found);
        } else if file_name(&path)
            .is_some_and(|name| name.starts_with("rollout-") && name.ends_with(".jsonl"))
        {
            found.push(path);
        }
    }
}

fn file_name(path: &Path) -> Option<&str> {
    path.file_name().and_then(|name| name.to_str())
}

/// The names Codex gave its conversations, by id; the latest given wins.
fn thread_names(config_dir: &Path) -> HashMap<String, String> {
    let Ok(text) = std::fs::read_to_string(config_dir.join("session_index.jsonl")) else {
        return HashMap::new();
    };
    text.lines()
        .filter_map(|line| serde_json::from_str::<Value>(line).ok())
        .filter_map(|entry| {
            let id = entry.get("id")?.as_str()?.to_string();
            let name = entry.get("thread_name")?.as_str()?.trim().to_string();
            (!name.is_empty()).then_some((id, name))
        })
        .collect()
}

/// What a list needs of one rollout.
#[derive(Debug, Clone)]
struct Read {
    id: String,
    cwd: String,
    first_prompt: Option<String>,
    last_prompt: Option<String>,
    updated: SystemTime,
    path: PathBuf,
}

impl Read {
    fn conversation(&self, names: &HashMap<String, String>) -> Conversation {
        let title = names
            .get(&self.id)
            .cloned()
            .or_else(|| self.first_prompt.clone())
            .unwrap_or_else(|| "Codex conversation".to_string());
        Conversation {
            id: self.id.clone(),
            title: clip(&title, TITLE_CHARS),
            last_prompt: self
                .last_prompt
                .as_ref()
                .filter(|last| Some(*last) != self.first_prompt.as_ref())
                .map(|last| clip(last, PROMPT_CHARS)),
            updated: self.updated,
            path: self.path.clone(),
        }
    }
}

/// What each rollout said when it was last read, with the size and time it had then: a list is
/// asked for on every letter of a search, and an unchanged file says the same.
/// A rollout's size and time when it was read, and what it said.
type Listed = (u64, Option<SystemTime>, Option<Read>);

static LISTED: LazyLock<Mutex<HashMap<PathBuf, Listed>>> = LazyLock::new(Default::default);

fn read_once(path: &Path) -> Option<Read> {
    let meta = std::fs::metadata(path).ok()?;
    let (len, modified) = (meta.len(), meta.modified().ok());
    if let Ok(listed) = LISTED.lock()
        && let Some((known_len, known_modified, read)) = listed.get(path)
        && *known_len == len
        && *known_modified == modified
    {
        return read.clone();
    }
    let read = read(path, modified.unwrap_or(SystemTime::UNIX_EPOCH));
    if let Ok(mut listed) = LISTED.lock() {
        listed.insert(path.to_path_buf(), (len, modified, read.clone()));
    }
    read
}

fn read(path: &Path, updated: SystemTime) -> Option<Read> {
    let file = std::fs::File::open(path).ok()?;
    let mut lines = BufReader::new(file).lines().map_while(Result::ok);
    let meta: Value = serde_json::from_str(&lines.next()?).ok()?;
    if meta.get("type").and_then(Value::as_str) != Some("session_meta") {
        return None;
    }
    let payload = meta.get("payload")?;
    let id = payload
        .get("id")
        .or_else(|| payload.get("session_id"))?
        .as_str()?
        .to_string();
    let cwd = payload.get("cwd")?.as_str()?.to_string();
    let mut first_prompt = None;
    let mut last_prompt = None;
    for line in lines {
        // Only the person's messages are wanted here: skip the rest without parsing it.
        if !line.contains("\"role\":\"user\"") {
            continue;
        }
        for event in parse_line(&line) {
            if let ChatEvent::User { text, .. } = event {
                if first_prompt.is_none() {
                    first_prompt = Some(text.clone());
                }
                last_prompt = Some(text);
            }
        }
    }
    Some(Read {
        id,
        cwd,
        first_prompt,
        last_prompt,
        updated,
        path: path.to_path_buf(),
    })
}

/// The start of `text` on one line, at most `max` characters.
fn clip(text: &str, max: usize) -> String {
    let line = text.split_whitespace().collect::<Vec<_>>().join(" ");
    match line.char_indices().nth(max) {
        Some((end, _)) => format!("{}…", line[..end].trim_end()),
        None => line,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const ID: &str = "01a2899b-3369-7513-a9f4-0acc0e5aadb3";

    fn rollout(cwd: &str) -> String {
        [
            format!(
                r#"{{"type":"session_meta","payload":{{"id":"{ID}","session_id":"{ID}","cwd":"{cwd}","originator":"codex_exec"}}}}"#
            ),
            r#"{"type":"response_item","payload":{"type":"message","role":"developer","content":[{"type":"input_text","text":"<permissions instructions>…"}]}}"#.into(),
            r#"{"type":"response_item","payload":{"type":"message","role":"user","content":[{"type":"input_text","text":"<environment_context>\n  <cwd>/w</cwd>\n</environment_context>"}]}}"#.into(),
            r#"{"type":"response_item","payload":{"type":"message","role":"user","content":[{"type":"input_text","text":"here is a plan, what would you improve?"}]}}"#.into(),
            r#"{"type":"response_item","payload":{"type":"reasoning","summary":[],"encrypted_content":"x"}}"#.into(),
            r#"{"type":"response_item","payload":{"type":"custom_tool_call","name":"exec","call_id":"call_1","input":"text(await tools.exec_command({cmd:`wc -l plans/kerai.md`}))\n"}}"#.into(),
            r#"{"type":"response_item","payload":{"type":"custom_tool_call_output","call_id":"call_1","output":[{"type":"input_text","text":"398"}]}}"#.into(),
            r#"{"type":"response_item","payload":{"type":"function_call","name":"shell","call_id":"call_2","arguments":"{\"command\":[\"git\",\"status\"]}"}}"#.into(),
            r#"{"type":"response_item","payload":{"type":"custom_tool_call","name":"apply_patch","call_id":"call_3","input":"*** Begin Patch\n*** Update File: plans/kerai.md\n@@\n-a\n+b\n*** End Patch"}}"#.into(),
            r#"{"type":"response_item","payload":{"type":"message","role":"assistant","content":[{"type":"output_text","text":"Three things to improve."}],"phase":"final"}}"#.into(),
            r#"{"type":"response_item","payload":{"type":"web_search_call","id":"ws_1","action":{"type":"search","query":"slack socket mode"}}}"#.into(),
            r#"{"type":"event_msg","payload":{"type":"task_complete"}}"#.into(),
            r#"{"type":"event_msg","payload":{"type":"task_complete","error":{"message":"You've hit your usage limit."}}}"#.into(),
            r#"{"type":"response_item","payload":{"type":"message","role":"user","content":[{"type":"input_text","text":"do not update the plan"}]}}"#.into(),
        ]
        .join("\n")
    }

    fn home_with(cwd: &str) -> tempfile::TempDir {
        let home = tempfile::tempdir().unwrap();
        let day = home.path().join("sessions/2026/12/18");
        std::fs::create_dir_all(&day).unwrap();
        std::fs::write(
            day.join(format!("rollout-2026-12-18T22-42-59-{ID}.jsonl")),
            rollout(cwd),
        )
        .unwrap();
        home
    }

    #[test]
    fn a_rollout_reads_as_what_was_said_and_done() {
        let events: Vec<ChatEvent> = rollout("/w").lines().flat_map(parse_line).collect();
        let said: Vec<String> = events
            .iter()
            .map(|event| match event {
                ChatEvent::User { text, .. } => format!("you: {text}"),
                ChatEvent::Assistant { text } => format!("codex: {text}"),
                ChatEvent::Tool {
                    body, path, name, ..
                } => format!(
                    "{name}: {}",
                    body.clone().or(path.clone()).unwrap_or_default()
                ),
                other => format!("{other:?}"),
            })
            .collect();
        assert_eq!(
            said,
            [
                "you: here is a plan, what would you improve?",
                "shell: wc -l plans/kerai.md",
                "shell: git status",
                "edit: plans/kerai.md",
                "codex: Three things to improve.",
                "web search: slack socket mode",
                "Error { text: \"You've hit your usage limit.\" }",
                "you: do not update the plan",
            ]
        );
    }

    #[test]
    fn a_conversation_is_found_by_its_id_and_listed_for_its_folder() {
        let home = home_with("/work/soromi");
        std::fs::write(
            home.path().join("session_index.jsonl"),
            format!(
                "{{\"id\":\"{ID}\",\"thread_name\":\"Review the plan\"}}\n{{\"id\":\"{ID}\",\"thread_name\":\"Improve the Kerai plan\"}}\n"
            ),
        )
        .unwrap();

        let path = find(home.path(), ID).expect("found");
        assert!(path.ends_with(format!("rollout-2026-12-18T22-42-59-{ID}.jsonl")));
        assert_eq!(find(home.path(), "../x"), None);

        let listed = list(home.path(), "/work/soromi");
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].id, ID);
        assert_eq!(listed[0].title, "Improve the Kerai plan");
        assert_eq!(
            listed[0].last_prompt.as_deref(),
            Some("do not update the plan")
        );
        assert!(list(home.path(), "/elsewhere").is_empty());
        assert!(conversation(home.path(), "/work/soromi", ID).is_some());
        assert!(conversation(home.path(), "/elsewhere", ID).is_none());

        let query = regex::bytes::Regex::new("(?i)three things").unwrap();
        assert!(mentions(&path, &query));
        let output = regex::bytes::Regex::new("398").unwrap();
        assert!(
            !mentions(&path, &output),
            "what a tool returned is not searched"
        );
    }

    #[test]
    fn without_a_name_a_conversation_goes_by_its_first_prompt() {
        let home = home_with("/w");
        let listed = list(home.path(), "/w");
        assert_eq!(listed[0].title, "here is a plan, what would you improve?");
    }
}
