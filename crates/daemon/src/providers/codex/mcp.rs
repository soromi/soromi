//! Codex's MCP servers for an account: `[mcp_servers.<name>]` tables in the `config.toml` of its
//! `CODEX_HOME`. Each table carries its own `enabled` switch, and `codex mcp list --json` says
//! whether a remote one is signed in (it does not try to reach it); `codex mcp login <name>` signs
//! in. Codex reaches remote servers over streamable HTTP only, not SSE.

use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};

use serde_json::Value;
use soromi_protocol::{
    IntegrationEdit, IntegrationSpec, IntegrationStatus, IntegrationTransport, IntegrationValueEdit,
};
use toml_edit::{Array, DocumentMut, InlineTable, Item, Table, TableLike, value};

use crate::integrations::{
    Entry, Health, McpConfig, ProjectEntry, edited_args, edited_values, refused,
};

pub(super) struct CodexMcp;

const FILE: &str = "config.toml";
const KEY: &str = "mcp_servers";
/// The settings of a table Soromi shows and changes.
const KNOWN: [&str; 6] = ["url", "http_headers", "command", "args", "env", "enabled"];

impl McpConfig for CodexMcp {
    fn file(&self, config_dir: &Path, _bound: bool) -> PathBuf {
        config_dir.join(FILE)
    }

    fn supports(&self, transport: IntegrationTransport) -> bool {
        transport != IntegrationTransport::Sse
    }

    fn read(&self, text: &str) -> anyhow::Result<Vec<Entry>> {
        let doc: DocumentMut = text.parse()?;
        let Some(servers) = doc.get(KEY).and_then(Item::as_table_like) else {
            return Ok(Vec::new());
        };
        Ok(servers
            .iter()
            .filter_map(|(name, item)| {
                let table = item.as_table_like()?;
                Some(Entry {
                    name: name.to_string(),
                    spec: spec_of(table)?,
                    enabled: table.get("enabled").and_then(Item::as_bool).unwrap_or(true),
                    extras: table
                        .iter()
                        .map(|(key, _)| key.to_string())
                        .filter(|key| !KNOWN.contains(&key.as_str()))
                        .collect(),
                    raw: item.to_string(),
                })
            })
            .collect())
    }

    fn write(&self, text: &str, name: &str, spec: &IntegrationSpec) -> anyhow::Result<String> {
        let mut doc: DocumentMut = text.parse()?;
        servers_mut(&mut doc)?.insert(name, Item::Table(table_of(spec)));
        Ok(doc.to_string())
    }

    fn carry(&self, from: &str, to: &str, name: &str) -> anyhow::Result<Option<String>> {
        let from: DocumentMut = from.parse()?;
        let Some(item) = from
            .get(KEY)
            .and_then(Item::as_table_like)
            .and_then(|servers| servers.get(name))
        else {
            return Ok(None);
        };
        let mut to: DocumentMut = to.parse()?;
        servers_mut(&mut to)?.insert(name, item.clone());
        if let Some(table) = server_mut(&mut to, name) {
            table.remove("enabled");
        }
        Ok(Some(to.to_string()))
    }

    fn edit(&self, text: &str, name: &str, edit: &IntegrationEdit) -> anyhow::Result<String> {
        let mut doc: DocumentMut = text.parse()?;
        let Some(table) = server_mut(&mut doc, name) else {
            return refused("It isn't there any more.");
        };
        let Some(spec) = spec_of(table) else {
            return refused("Soromi can't read its entry.");
        };
        if spec.transport == IntegrationTransport::Stdio {
            if edit.url.is_some() || edit.headers.is_some() {
                return refused("A local command has no address or headers.");
            }
        } else if edit.command.is_some() || edit.args.is_some() || edit.env.is_some() {
            return refused("A remote server has no command or variables.");
        }
        if let Some(url) = &edit.url {
            table.insert("url", value(url.trim()));
        }
        if let Some(command) = &edit.command {
            table.insert("command", value(command.trim()));
        }
        if let Some(args) = &edit.args {
            let args = edited_args(&spec.args, args)?;
            table.insert("args", value(args.into_iter().collect::<Array>()));
        }
        for (key, now, edits) in [
            ("http_headers", &spec.headers, &edit.headers),
            ("env", &spec.env, &edit.env),
        ] {
            if let Some(edits) = edits {
                edit_values(table, key, now, edits)?;
            }
        }
        Ok(doc.to_string())
    }

    fn remove(&self, text: &str, name: &str) -> anyhow::Result<Option<String>> {
        let mut doc: DocumentMut = text.parse()?;
        let removed = doc
            .get_mut(KEY)
            .and_then(Item::as_table_like_mut)
            .and_then(|servers| servers.remove(name))
            .is_some();
        Ok(removed.then(|| doc.to_string()))
    }

    fn has_switch(&self) -> bool {
        true
    }

    // `enabled = false` turns a server off in place; on is the default, so the key goes away.
    fn set_enabled(&self, text: &str, name: &str, enabled: bool) -> anyhow::Result<Option<String>> {
        let mut doc: DocumentMut = text.parse()?;
        let Some(table) = server_mut(&mut doc, name) else {
            return Ok(None);
        };
        if enabled {
            table.remove("enabled");
        } else {
            table.insert("enabled", value(false));
        }
        Ok(Some(doc.to_string()))
    }

    // A project's own `.codex/config.toml` (which Codex reads only in a project it trusts).
    fn projects(&self, _text: &str, file: &Path, dirs: &[PathBuf]) -> Vec<ProjectEntry> {
        let mut found: Vec<ProjectEntry> = Vec::new();
        for dir in dirs {
            let own = dir.join(".codex").join(FILE);
            if own == file || found.iter().any(|known| known.file == own) {
                continue;
            }
            let listed = std::fs::read_to_string(&own)
                .ok()
                .and_then(|text| self.read(&text).ok());
            for entry in listed.unwrap_or_default() {
                found.push(ProjectEntry {
                    entry,
                    dir: dir.clone(),
                    file: own.clone(),
                    below: true,
                });
            }
        }
        found
    }

    fn health_args(&self) -> &'static [&'static str] {
        &["mcp", "list", "--json"]
    }

    // A JSON list of `{ name, enabled, auth_status, … }`: `o_auth` and `bearer_token` are signed
    // in, `not_logged_in` is not; `unknown` (never asked) and `unsupported` (a local command) say
    // nothing.
    fn parse_health(&self, output: &str) -> HashMap<String, Health> {
        let start = output.find('[').unwrap_or(output.len());
        let Ok(Value::Array(list)) = serde_json::from_str::<Value>(output[start..].trim()) else {
            return HashMap::new();
        };
        list.iter()
            .filter_map(|server| {
                let name = server.get("name")?.as_str()?.to_string();
                let auth = server
                    .get("auth_status")
                    .and_then(Value::as_str)
                    .unwrap_or("unknown");
                let status = match auth {
                    "o_auth" | "bearer_token" => IntegrationStatus::Connected,
                    "not_logged_in" => IntegrationStatus::NeedsLogin,
                    _ => IntegrationStatus::Unknown,
                };
                Some((
                    name,
                    Health {
                        status,
                        detail: None,
                    },
                ))
            })
            .collect()
    }

    fn login_args(&self, name: &str) -> Vec<String> {
        ["mcp", "login", name].map(str::to_string).to_vec()
    }

    fn logout_args(&self, name: &str) -> Vec<String> {
        ["mcp", "logout", name].map(str::to_string).to_vec()
    }
}

/// The `[mcp_servers]` table, made (implicit, so no bare header is printed) when missing.
fn servers_mut(doc: &mut DocumentMut) -> anyhow::Result<&mut dyn TableLike> {
    if !doc.contains_key(KEY) {
        let mut table = Table::new();
        table.set_implicit(true);
        doc[KEY] = Item::Table(table);
    }
    doc[KEY]
        .as_table_like_mut()
        .ok_or_else(|| anyhow::anyhow!("{KEY} is not a table"))
}

fn server_mut<'a>(doc: &'a mut DocumentMut, name: &str) -> Option<&'a mut dyn TableLike> {
    doc.get_mut(KEY)?
        .as_table_like_mut()?
        .get_mut(name)?
        .as_table_like_mut()
}

fn edit_values(
    table: &mut dyn TableLike,
    key: &str,
    now: &BTreeMap<String, String>,
    edits: &[IntegrationValueEdit],
) -> anyhow::Result<()> {
    let (gone, set) = edited_values(now, edits)?;
    if gone.is_empty() && set.is_empty() {
        return Ok(());
    }
    if table.get(key).is_none() {
        table.insert(key, value(InlineTable::new()));
    }
    let Some(values) = table.get_mut(key).and_then(Item::as_table_like_mut) else {
        anyhow::bail!("{key} is not a table");
    };
    for name in gone {
        values.remove(&name);
    }
    for (name, text) in set {
        values.insert(name, value(text));
    }
    if values.is_empty() {
        table.remove(key);
    }
    Ok(())
}

/// What one server table means: `url` is a remote server (its `http_headers` are its headers),
/// `command` a local one. A table with neither is not a server.
fn spec_of(table: &dyn TableLike) -> Option<IntegrationSpec> {
    let text = |key: &str| table.get(key).and_then(Item::as_str).map(str::to_string);
    if let Some(url) = text("url") {
        return Some(IntegrationSpec {
            transport: IntegrationTransport::Http,
            url: Some(url),
            headers: strings_of(table.get("http_headers")),
            ..Default::default()
        });
    }
    let command = text("command")?;
    Some(IntegrationSpec {
        transport: IntegrationTransport::Stdio,
        command: Some(command),
        args: table
            .get("args")
            .and_then(Item::as_array)
            .map(|args| {
                args.iter()
                    .filter_map(|arg| arg.as_str())
                    .map(str::to_string)
                    .collect()
            })
            .unwrap_or_default(),
        env: strings_of(table.get("env")),
        ..Default::default()
    })
}

fn strings_of(item: Option<&Item>) -> BTreeMap<String, String> {
    item.and_then(Item::as_table_like)
        .map(|table| {
            table
                .iter()
                .filter_map(|(key, value)| Some((key.to_string(), value.as_str()?.to_string())))
                .collect()
        })
        .unwrap_or_default()
}

/// A server as the file spells it.
fn table_of(spec: &IntegrationSpec) -> Table {
    let mut table = Table::new();
    match spec.transport {
        IntegrationTransport::Http | IntegrationTransport::Sse => {
            table["url"] = value(spec.url.clone().unwrap_or_default());
            if !spec.headers.is_empty() {
                table["http_headers"] = value(inline_of(&spec.headers));
            }
        }
        IntegrationTransport::Stdio => {
            table["command"] = value(spec.command.clone().unwrap_or_default());
            let mut args = Array::new();
            for arg in &spec.args {
                args.push(arg.as_str());
            }
            table["args"] = value(args);
            if !spec.env.is_empty() {
                table["env"] = value(inline_of(&spec.env));
            }
        }
    }
    table
}

fn inline_of(map: &BTreeMap<String, String>) -> InlineTable {
    let mut inline = InlineTable::new();
    for (key, val) in map {
        inline.insert(key, val.as_str().into());
    }
    inline
}

#[cfg(test)]
mod tests {
    use super::*;
    use soromi_protocol::IntegrationArgEdit;

    const DOC: &str = "# mine\nmodel = \"gpt-5\"\n\n[mcp_servers.fs]\ncommand = \"npx\" # run\nargs = [\"-y\", \"fs\"]\nstartup_timeout_sec = 20\n\n[mcp_servers.fs.env]\nA = \"1\"\nB = \"2\"\n\n[mcp_servers.linear]\nurl = \"https://mcp.linear.app/mcp\"\nbearer_token_env_var = \"T\"\n\n[tui]\nx = 1\n";

    fn entry(text: &str, name: &str) -> Entry {
        let found = CodexMcp.read(text).unwrap();
        found.into_iter().find(|e| e.name == name).unwrap()
    }

    #[test]
    fn an_edit_touches_only_what_it_names() {
        let value = |name: &str, value: Option<&str>| IntegrationValueEdit {
            name: name.into(),
            value: value.map(str::to_string),
        };
        let edit = IntegrationEdit {
            args: Some(vec![
                IntegrationArgEdit {
                    keep: Some(1),
                    value: None,
                },
                IntegrationArgEdit {
                    keep: None,
                    value: Some("new".into()),
                },
            ]),
            env: Some(vec![value("A", None), value("B", Some("3"))]),
            ..Default::default()
        };
        let after = CodexMcp.edit(DOC, "fs", &edit).unwrap();
        let wanted = DOC
            .replace("[\"-y\", \"fs\"]", "[\"fs\", \"new\"]")
            .replace("B = \"2\"", "B = \"3\"");
        assert_eq!(after, wanted);
        assert_eq!(entry(&after, "fs").extras, ["startup_timeout_sec"]);

        let edit = IntegrationEdit {
            headers: Some(vec![value("X", Some("1"))]),
            ..Default::default()
        };
        let after = CodexMcp.edit(DOC, "linear", &edit).unwrap();
        assert_eq!(entry(&after, "linear").spec.headers["X"], "1");
        assert!(after.contains("bearer_token_env_var = \"T\""));
        let none = IntegrationEdit {
            headers: Some(vec![]),
            ..Default::default()
        };
        assert_eq!(CodexMcp.edit(&after, "linear", &none).unwrap(), DOC);
        let wrong = IntegrationEdit {
            url: Some("https://x".into()),
            ..Default::default()
        };
        assert!(CodexMcp.edit(DOC, "fs", &wrong).is_err());
        assert!(CodexMcp.edit(DOC, "gone", &none).is_err());
    }

    #[test]
    fn servers_are_added_switched_and_removed_in_place() {
        let mut linear = IntegrationSpec {
            transport: IntegrationTransport::Http,
            url: Some("https://x/mcp".into()),
            ..Default::default()
        };
        linear
            .headers
            .insert("Authorization".into(), "Bearer t".into());
        let text = CodexMcp.write(DOC, "x", &linear).unwrap();
        assert_eq!(entry(&text, "x").spec, linear);
        assert!(text.starts_with("# mine\nmodel = \"gpt-5\"\n"));
        assert!(text.contains("http_headers = { Authorization = \"Bearer t\" }"));
        assert_eq!(CodexMcp.remove(&text, "never").unwrap(), None);

        let off = CodexMcp.set_enabled(DOC, "fs", false).unwrap().unwrap();
        assert!(!entry(&off, "fs").enabled);
        assert_eq!(
            CodexMcp.set_enabled(&off, "fs", true).unwrap().unwrap(),
            DOC
        );
        assert_eq!(CodexMcp.set_enabled(DOC, "never", false).unwrap(), None);

        let spec = IntegrationSpec {
            transport: IntegrationTransport::Stdio,
            command: Some("npx".into()),
            args: vec!["a".into()],
            ..Default::default()
        };
        assert_eq!(
            CodexMcp.write("", "pw", &spec).unwrap(),
            "[mcp_servers.pw]\ncommand = \"npx\"\nargs = [\"a\"]\n"
        );
        assert!(CodexMcp.write("not = = toml", "x", &spec).is_err());
        assert!(CodexMcp.write("mcp_servers = 1", "x", &spec).is_err());
    }

    #[test]
    fn a_server_is_carried_to_another_accounts_file_whole() {
        let to = "# theirs\nmodel = \"x\"\n";
        let text = CodexMcp.carry(DOC, to, "fs").unwrap().unwrap();
        assert!(text.starts_with("# theirs\nmodel = \"x\"\n"), "{text}");
        assert_eq!(entry(&text, "fs").extras, ["startup_timeout_sec"]);
        assert_eq!(entry(&text, "fs").spec, entry(DOC, "fs").spec);
        let off = CodexMcp.set_enabled(DOC, "fs", false).unwrap().unwrap();
        let text = CodexMcp.carry(&off, "", "fs").unwrap().unwrap();
        assert!(entry(&text, "fs").enabled);
        assert_eq!(CodexMcp.carry(DOC, to, "never").unwrap(), None);
    }

    #[test]
    fn a_project_has_its_own_file_and_the_accounts_is_not_one() {
        let dir = tempfile::tempdir().unwrap();
        for at in ["home", "work"] {
            let codex = dir.path().join(at).join(".codex");
            std::fs::create_dir_all(&codex).unwrap();
            std::fs::write(codex.join(FILE), "[mcp_servers.p]\ncommand = \"x\"\n").unwrap();
        }
        let dirs = [dir.path().join("home"), dir.path().join("work")];
        let file = dirs[0].join(".codex").join(FILE);
        let found = CodexMcp.projects("", &file, &dirs);
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].dir, dirs[1]);
    }

    #[test]
    fn the_clis_json_list_is_read() {
        let health = CodexMcp.parse_health(
            r#"[
              {"name":"off","enabled":false,"auth_status":"unsupported","transport":{"type":"stdio"}},
              {"name":"remote","enabled":true,"auth_status":"unknown","transport":{"type":"streamable_http"}},
              {"name":"tok","enabled":true,"auth_status":"bearer_token","transport":{"type":"streamable_http"}},
              {"name":"linear","enabled":true,"auth_status":"o_auth","transport":{"type":"streamable_http"}},
              {"name":"gh","enabled":true,"auth_status":"not_logged_in","transport":{"type":"streamable_http"}}
            ]"#,
        );
        assert_eq!(health["off"].status, IntegrationStatus::Unknown);
        assert_eq!(health["remote"].status, IntegrationStatus::Unknown);
        assert_eq!(health["tok"].status, IntegrationStatus::Connected);
        assert_eq!(health["linear"].status, IntegrationStatus::Connected);
        assert_eq!(health["gh"].status, IntegrationStatus::NeedsLogin);
        assert!(CodexMcp.parse_health("not json").is_empty());
    }
}
