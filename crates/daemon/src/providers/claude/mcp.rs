//! Claude Code's MCP servers for an account: the `mcpServers` object at the top of its
//! `.claude.json` (its "user" scope). That file is in the config dir when `CLAUDE_CONFIG_DIR` names
//! one, and otherwise beside `~/.claude`, not in it. The same file keeps servers for single
//! projects (`projects.<path>.mcpServers`, its "local" scope), and a project may have an
//! `.mcp.json` of its own. `claude mcp list` checks each server, and names the claude.ai connectors
//! and plugins' servers too. The file has no switch at the user scope, so turned-off servers are
//! kept aside by Soromi. Claude takes `.claude.json.lock` to write it.

use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};

use serde_json::Value;
use soromi_protocol::{
    IntegrationEdit, IntegrationScope, IntegrationSpec, IntegrationStatus, IntegrationTransport,
    IntegrationValueEdit,
};

use crate::integrations::json::Members;
use crate::integrations::{
    Entry, Health, McpConfig, ProjectEntry, display_path, edited_args, edited_values, refused,
};

pub(super) struct ClaudeMcp;

const FILE: &str = ".claude.json";
const SHARED: &str = ".mcp.json";
const KEY: &str = "mcpServers";
/// The settings of an entry Soromi shows and changes.
const KNOWN: [&str; 6] = ["type", "url", "headers", "command", "args", "env"];

impl McpConfig for ClaudeMcp {
    fn file(&self, config_dir: &Path, bound: bool) -> PathBuf {
        if bound {
            config_dir.join(FILE)
        } else {
            config_dir.parent().unwrap_or(config_dir).join(FILE)
        }
    }

    fn locks(&self) -> bool {
        true
    }

    fn supports(&self, _transport: IntegrationTransport) -> bool {
        true
    }

    fn takes_client(&self) -> bool {
        true
    }

    fn read(&self, text: &str) -> anyhow::Result<Vec<Entry>> {
        servers(&Members::parse(text)?)
    }

    fn write(&self, text: &str, name: &str, spec: &IntegrationSpec) -> anyhow::Result<String> {
        self.write_raw(text, name, &text_of(spec))
    }

    fn write_raw(&self, text: &str, name: &str, raw: &str) -> anyhow::Result<String> {
        change(text, |servers| {
            servers.set(name, raw.to_string());
            Ok(())
        })
    }

    fn edit(&self, text: &str, name: &str, edit: &IntegrationEdit) -> anyhow::Result<String> {
        change(text, |servers| {
            let Some(raw) = servers.get(name) else {
                return refused("It isn't there any more.");
            };
            let Some(spec) = spec_of(raw) else {
                return refused("Soromi can't read its entry.");
            };
            let mut entry = Members::parse(raw)?;
            if spec.transport == IntegrationTransport::Stdio {
                if edit.url.is_some() || edit.headers.is_some() {
                    return refused("A local command has no address or headers.");
                }
            } else if edit.command.is_some() || edit.args.is_some() || edit.env.is_some() {
                return refused("A remote server has no command or variables.");
            }
            if let Some(url) = &edit.url {
                entry.set("url", string(url.trim()));
            }
            if let Some(command) = &edit.command {
                entry.set("command", string(command.trim()));
            }
            if let Some(args) = &edit.args {
                let args = edited_args(&spec.args, args)?;
                entry.set("args", serde_json::to_string(&args)?);
            }
            for (key, now, edits) in [
                ("headers", &spec.headers, &edit.headers),
                ("env", &spec.env, &edit.env),
            ] {
                if let Some(edits) = edits {
                    edit_values(&mut entry, key, now, edits)?;
                }
            }
            let raw = entry.text(2);
            servers.set(name, raw);
            Ok(())
        })
    }

    fn remove(&self, text: &str, name: &str) -> anyhow::Result<Option<String>> {
        let there = Members::parse(text)?
            .get(KEY)
            .is_some_and(|servers| Members::parse(servers).is_ok_and(|s| s.get(name).is_some()));
        if !there {
            return Ok(None);
        }
        change(text, |servers| {
            servers.remove(name);
            Ok(())
        })
        .map(Some)
    }

    fn projects(&self, text: &str, file: &Path, dirs: &[PathBuf]) -> Vec<ProjectEntry> {
        let mut found = Vec::new();
        for (dir, project) in projects(text) {
            let off = names(&project, "disabledMcpServers");
            for mut entry in servers(&project).unwrap_or_default() {
                entry.enabled = !off.contains(&entry.name);
                found.push(ProjectEntry {
                    entry,
                    dir: PathBuf::from(&dir),
                    file: file.to_path_buf(),
                    below: false,
                });
            }
        }
        // A shared file counts for the folders below it, so those above each folder too.
        let mut looked: Vec<&Path> = Vec::new();
        for dir in dirs.iter().flat_map(|dir| dir.ancestors()) {
            if looked.contains(&dir) {
                continue;
            }
            looked.push(dir);
            let file = dir.join(SHARED);
            let Ok(text) = std::fs::read_to_string(&file) else {
                continue;
            };
            let listed = Members::parse(&text).and_then(|doc| servers(&doc));
            for entry in listed.unwrap_or_default() {
                found.push(ProjectEntry {
                    entry,
                    dir: dir.to_path_buf(),
                    file: file.clone(),
                    below: true,
                });
            }
        }
        found
    }

    fn off_in(&self, text: &str) -> HashMap<String, Vec<String>> {
        let mut off: HashMap<String, Vec<String>> = HashMap::new();
        for (dir, project) in projects(text) {
            for name in names(&project, "disabledMcpServers") {
                off.entry(name)
                    .or_default()
                    .push(display_path(Path::new(&dir)));
            }
        }
        off
    }

    fn health_args(&self) -> &'static [&'static str] {
        &["mcp", "list"]
    }

    // One line per server: `name: <target> - ✔ Connected`, `… - ! Needs authentication`,
    // `… - ✘ Failed to connect — <why>`, `… - ⏸ Pending approval (…)`. Other lines are chatter
    // ("Checking MCP server health…").
    fn parse_health(&self, output: &str) -> HashMap<String, Health> {
        output
            .lines()
            .filter_map(|line| {
                let (name, rest) = line.split_once(": ")?;
                let (mark, words) = ["✔", "!", "✘", "⏸"].iter().find_map(|mark| {
                    let at = rest.rfind(&format!(" - {mark} "))?;
                    Some((*mark, rest[at + 4 + mark.len()..].trim()))
                })?;
                let status = match mark {
                    "✔" => IntegrationStatus::Connected,
                    "✘" => IntegrationStatus::Failed,
                    "!" if words.to_lowercase().contains("authenticat") => {
                        IntegrationStatus::NeedsLogin
                    }
                    _ => IntegrationStatus::Unknown,
                };
                let detail = matches!(
                    status,
                    IntegrationStatus::Failed | IntegrationStatus::Unknown
                )
                .then(|| words.to_string());
                Some((name.trim().to_string(), Health { status, detail }))
            })
            .collect()
    }

    fn elsewhere(&self, name: &str) -> Option<IntegrationScope> {
        if name.starts_with("claude.ai ") {
            Some(IntegrationScope::Connector)
        } else if name.starts_with("plugin:") {
            Some(IntegrationScope::Plugin)
        } else {
            None
        }
    }

    fn login_args(&self, name: &str) -> Vec<String> {
        ["mcp", "login", name].map(str::to_string).to_vec()
    }

    fn logout_args(&self, name: &str) -> Vec<String> {
        ["mcp", "logout", name].map(str::to_string).to_vec()
    }

    fn signed_out(&self, success: bool, output: &str) -> bool {
        // One that never signs in this way is refused, having nothing to clear.
        success || output.contains("no stored credentials to clear")
    }
}

/// The text with its servers changed, everything else in it as it is.
fn change(
    text: &str,
    change: impl FnOnce(&mut Members) -> anyhow::Result<()>,
) -> anyhow::Result<String> {
    let mut doc = Members::parse(text)?;
    let mut servers = match doc.get(KEY) {
        Some(servers) => Members::parse(servers)?,
        None => Members::default(),
    };
    change(&mut servers)?;
    doc.set(KEY, servers.text(1));
    Ok(doc.text(0))
}

fn servers(doc: &Members) -> anyhow::Result<Vec<Entry>> {
    let Some(servers) = doc.get(KEY) else {
        return Ok(Vec::new());
    };
    Ok(Members::parse(servers)?
        .iter()
        .filter_map(|(name, raw)| {
            Some(Entry {
                name: name.to_string(),
                spec: spec_of(raw)?,
                enabled: true,
                extras: Members::parse(raw)
                    .ok()?
                    .iter()
                    .map(|(key, _)| key.to_string())
                    .filter(|key| !KNOWN.contains(&key.as_str()))
                    .collect(),
                raw: raw.to_string(),
            })
        })
        .collect())
}

fn projects(text: &str) -> Vec<(String, Members)> {
    let projects = Members::parse(text)
        .ok()
        .and_then(|doc| Members::parse(doc.get("projects")?).ok())
        .unwrap_or_default();
    projects
        .iter()
        .filter_map(|(dir, project)| Some((dir.to_string(), Members::parse(project).ok()?)))
        .collect()
}

fn names(project: &Members, key: &str) -> Vec<String> {
    project
        .get(key)
        .and_then(|list| serde_json::from_str(list).ok())
        .unwrap_or_default()
}

fn edit_values(
    entry: &mut Members,
    key: &str,
    now: &BTreeMap<String, String>,
    edits: &[IntegrationValueEdit],
) -> anyhow::Result<()> {
    let (gone, set) = edited_values(now, edits)?;
    if gone.is_empty() && set.is_empty() {
        return Ok(());
    }
    let mut values = match entry.get(key) {
        Some(values) => Members::parse(values)?,
        None => Members::default(),
    };
    for name in gone {
        values.remove(&name);
    }
    for (name, value) in set {
        values.set(name, string(value));
    }
    if values.is_empty() {
        entry.remove(key);
    } else {
        entry.set(key, values.text(3));
    }
    Ok(())
}

fn string(text: &str) -> String {
    Value::String(text.to_string()).to_string()
}

/// What one of the file's server objects means. `type` is `http`, `sse` or `stdio`; left out, a
/// `command` means stdio and a `url` a remote server (as the CLI reads one it wrote itself).
fn spec_of(raw: &str) -> Option<IntegrationSpec> {
    let value: Value = serde_json::from_str(raw).ok()?;
    let object = value.as_object()?;
    let text = |key: &str| object.get(key).and_then(Value::as_str).map(str::to_string);
    let transport = match object.get("type").and_then(Value::as_str) {
        Some("http") | Some("streamable-http") => IntegrationTransport::Http,
        Some("sse") => IntegrationTransport::Sse,
        Some("stdio") => IntegrationTransport::Stdio,
        Some(_) => return None,
        None if object.contains_key("command") => IntegrationTransport::Stdio,
        None if object.contains_key("url") => IntegrationTransport::Http,
        None => return None,
    };
    Some(IntegrationSpec {
        transport,
        url: text("url"),
        headers: strings_of(object.get("headers")),
        command: text("command"),
        args: object
            .get("args")
            .and_then(Value::as_array)
            .map(|args| {
                args.iter()
                    .filter_map(Value::as_str)
                    .map(str::to_string)
                    .collect()
            })
            .unwrap_or_default(),
        env: strings_of(object.get("env")),
        client: None,
    })
}

fn strings_of(value: Option<&Value>) -> BTreeMap<String, String> {
    value
        .and_then(Value::as_object)
        .map(|map| {
            map.iter()
                .filter_map(|(key, value)| Some((key.clone(), value.as_str()?.to_string())))
                .collect()
        })
        .unwrap_or_default()
}

/// A server as the file spells it.
fn text_of(spec: &IntegrationSpec) -> String {
    let mut entry = Members::default();
    let kind = match spec.transport {
        IntegrationTransport::Http => "http",
        IntegrationTransport::Sse => "sse",
        IntegrationTransport::Stdio => "stdio",
    };
    entry.set("type", string(kind));
    let values = |values: &BTreeMap<String, String>| {
        let mut members = Members::default();
        for (name, value) in values {
            members.set(name, string(value));
        }
        members.text(3)
    };
    if spec.transport == IntegrationTransport::Stdio {
        entry.set("command", string(spec.command.as_deref().unwrap_or("")));
        entry.set("args", Value::from(spec.args.clone()).to_string());
        if !spec.env.is_empty() {
            entry.set("env", values(&spec.env));
        }
    } else {
        entry.set("url", string(spec.url.as_deref().unwrap_or("")));
        if !spec.headers.is_empty() {
            entry.set("headers", values(&spec.headers));
        }
        if let Some(client) = &spec.client {
            let mut oauth = Members::default();
            oauth.set("clientId", string(&client.client_id));
            if let Some(port) = client.callback_port {
                oauth.set("callbackPort", port.to_string());
            }
            entry.set("oauth", oauth.text(3));
        }
    }
    entry.text(2)
}

#[cfg(test)]
mod tests {
    use super::*;
    use soromi_protocol::IntegrationArgEdit;

    const DOC: &str = "{\n  \"zeta\": 1.10,\n  \"mcpServers\": {\n    \"pg\": {\n      \"type\": \"stdio\",\n      \"command\": \"npx\",\n      \"args\": [\"-y\", \"pg\", \"--dsn\", \"postgres://u:p@h/db\"],\n      \"env\": {\n        \"B\": \"2\",\n        \"A\": \"1\"\n      },\n      \"timeout\": 9000\n    },\n    \"linear\": {\n      \"type\": \"http\",\n      \"url\": \"https://mcp.linear.app/mcp\",\n      \"oauth\": {\"clientId\": \"x\"}\n    }\n  },\n  \"alpha\": {}\n}";

    fn entry(text: &str, name: &str) -> Entry {
        let found = ClaudeMcp.read(text).unwrap();
        found.into_iter().find(|e| e.name == name).unwrap()
    }

    fn value(name: &str, value: Option<&str>) -> IntegrationValueEdit {
        IntegrationValueEdit {
            name: name.into(),
            value: value.map(str::to_string),
        }
    }

    #[test]
    fn the_default_account_is_beside_its_config_dir_and_a_named_one_in_it() {
        let dir = Path::new("/home/me/.claude");
        assert_eq!(
            ClaudeMcp.file(dir, false),
            Path::new("/home/me/.claude.json")
        );
        assert_eq!(
            ClaudeMcp.file(dir, true),
            Path::new("/home/me/.claude/.claude.json")
        );
    }

    #[test]
    fn an_edit_touches_only_what_it_names() {
        let keep = |at| IntegrationArgEdit {
            keep: Some(at),
            value: None,
        };
        let edit = IntegrationEdit {
            args: Some(vec![
                keep(0),
                IntegrationArgEdit {
                    keep: None,
                    value: Some("pg2".into()),
                },
                keep(2),
                keep(3),
            ]),
            env: Some(vec![value("A", None), value("B", Some("3"))]),
            ..Default::default()
        };
        let after = ClaudeMcp.edit(DOC, "pg", &edit).unwrap();
        let wanted = DOC
            .replace(
                "[\"-y\", \"pg\", \"--dsn\", \"postgres://u:p@h/db\"]",
                "[\"-y\",\"pg2\",\"--dsn\",\"postgres://u:p@h/db\"]",
            )
            .replace("\"B\": \"2\"", "\"B\": \"3\"");
        assert_eq!(after, wanted);
        assert_eq!(entry(&after, "pg").extras, ["timeout"]);

        let edit = IntegrationEdit {
            url: Some("https://new/mcp".into()),
            headers: Some(vec![value("X", Some("1"))]),
            ..Default::default()
        };
        let after = ClaudeMcp.edit(DOC, "linear", &edit).unwrap();
        let linear = entry(&after, "linear");
        assert_eq!(linear.spec.url.as_deref(), Some("https://new/mcp"));
        assert_eq!(linear.spec.headers["X"], "1");
        assert_eq!(linear.extras, ["oauth"]);
        let none = IntegrationEdit {
            headers: Some(vec![]),
            ..Default::default()
        };
        let bare = ClaudeMcp.edit(&after, "linear", &none).unwrap();
        assert!(!entry(&bare, "linear").raw.contains("headers"));
    }

    #[test]
    fn an_edit_that_makes_no_sense_is_refused() {
        for (name, edit) in [
            ("gone", IntegrationEdit::default()),
            (
                "pg",
                IntegrationEdit {
                    url: Some("https://x".into()),
                    ..Default::default()
                },
            ),
            (
                "linear",
                IntegrationEdit {
                    command: Some("x".into()),
                    ..Default::default()
                },
            ),
            (
                "pg",
                IntegrationEdit {
                    env: Some(vec![value("NEW", None)]),
                    ..Default::default()
                },
            ),
            (
                "pg",
                IntegrationEdit {
                    env: Some(vec![value("A", None), value("A", None)]),
                    ..Default::default()
                },
            ),
            (
                "pg",
                IntegrationEdit {
                    args: Some(vec![IntegrationArgEdit {
                        keep: Some(9),
                        value: None,
                    }]),
                    ..Default::default()
                },
            ),
        ] {
            assert!(ClaudeMcp.edit(DOC, name, &edit).is_err(), "{name} {edit:?}");
        }
    }

    #[test]
    fn an_entry_taken_out_goes_back_byte_for_byte_with_the_rest_untouched() {
        let raw = entry(DOC, "linear").raw;
        let without = ClaudeMcp.remove(DOC, "linear").unwrap().unwrap();
        assert_eq!(ClaudeMcp.read(&without).unwrap().len(), 1);
        assert_eq!(ClaudeMcp.write_raw(&without, "linear", &raw).unwrap(), DOC);
        assert_eq!(ClaudeMcp.remove(DOC, "never").unwrap(), None);
        assert!(
            ClaudeMcp
                .write("{ broken", "x", &IntegrationSpec::default())
                .is_err()
        );
        assert!(
            ClaudeMcp
                .write("{\"mcpServers\": []}", "x", &IntegrationSpec::default())
                .is_err()
        );
    }

    #[test]
    fn a_new_server_is_spelled_as_claude_does() {
        let spec = IntegrationSpec {
            transport: IntegrationTransport::Stdio,
            command: Some("npx".into()),
            args: vec!["-y".into()],
            env: BTreeMap::from([("K".to_string(), "v\"".to_string())]),
            ..Default::default()
        };
        let text = ClaudeMcp.write("", "x", &spec).unwrap();
        assert_eq!(entry(&text, "x").spec, spec);
        let value: Value = serde_json::from_str(&text).unwrap();
        assert_eq!(value["mcpServers"]["x"]["type"], "stdio");
    }

    #[test]
    fn a_server_that_wants_a_client_it_knows_is_given_one() {
        let spec = IntegrationSpec {
            url: Some("https://mcp.slack.com/mcp".into()),
            client: Some(soromi_protocol::IntegrationClient {
                client_id: "1.2".into(),
                callback_port: Some(3118),
            }),
            ..Default::default()
        };
        let text = ClaudeMcp.write("", "slack", &spec).unwrap();
        let value: Value = serde_json::from_str(&text).unwrap();
        assert_eq!(
            value["mcpServers"]["slack"]["oauth"],
            serde_json::json!({ "clientId": "1.2", "callbackPort": 3118 })
        );
        assert_eq!(entry(&text, "slack").extras, ["oauth"]);
    }

    #[test]
    fn projects_have_their_own_kept_in_the_accounts_file_or_shared_above_them() {
        let dir = tempfile::tempdir().unwrap();
        let sub = dir.path().join("repo/sub");
        std::fs::create_dir_all(&sub).unwrap();
        std::fs::write(
            dir.path().join("repo/.mcp.json"),
            r#"{"mcpServers":{"shared":{"command":"true"}}}"#,
        )
        .unwrap();
        std::fs::write(sub.join(".mcp.json"), "not json").unwrap();
        let text = r#"{"projects":{"/w/a":{"mcpServers":{"loc":{"command":"x"},"offed":{"command":"y"}},"disabledMcpServers":["offed","linear"]},"/w/b":{}}}"#;
        let dirs = [sub.clone(), dir.path().join("repo")];
        let found = ClaudeMcp.projects(text, Path::new("/f"), &dirs);
        let told: Vec<(&str, &Path, bool, bool)> = found
            .iter()
            .filter(|p| !p.below || p.dir.starts_with(dir.path()))
            .map(|p| {
                (
                    p.entry.name.as_str(),
                    p.dir.as_path(),
                    p.below,
                    p.entry.enabled,
                )
            })
            .collect();
        let repo = dir.path().join("repo");
        assert_eq!(
            told,
            [
                ("loc", Path::new("/w/a"), false, true),
                ("offed", Path::new("/w/a"), false, false),
                ("shared", repo.as_path(), true, true),
            ]
        );
        assert_eq!(ClaudeMcp.off_in(text)["linear"], ["/w/a"]);
    }

    #[test]
    fn the_clis_health_lines_are_read() {
        let health = ClaudeMcp.parse_health(
            "Checking MCP server health…\n\n\
             demo: https://mcp.linear.app/mcp (HTTP) - ! Needs authentication\n\
             fs: npx -y fs - x /tmp - ✔ Connected\n\
             broken: node ./x.js - ✘ Failed to connect — CLOSED: it - went\n\
             claude.ai Claude Docs: https://x/mcp - ✔ Connected\n\
             otakit: npx -y @otakit/cli mcp - ⏸ Pending approval (run `claude` to approve)\n",
        );
        assert_eq!(health["demo"].status, IntegrationStatus::NeedsLogin);
        assert_eq!(health["demo"].detail, None);
        assert_eq!(health["fs"].status, IntegrationStatus::Connected);
        assert_eq!(health["broken"].status, IntegrationStatus::Failed);
        assert_eq!(
            health["broken"].detail.as_deref(),
            Some("Failed to connect — CLOSED: it - went")
        );
        assert_eq!(health["otakit"].status, IntegrationStatus::Unknown);
        assert_eq!(health.len(), 5);
        let scope = |name| ClaudeMcp.elsewhere(name);
        assert_eq!(
            scope("claude.ai Claude Docs"),
            Some(IntegrationScope::Connector)
        );
        assert_eq!(scope("plugin:figma:figma"), Some(IntegrationScope::Plugin));
        assert_eq!(scope("demo"), None);
    }
}
