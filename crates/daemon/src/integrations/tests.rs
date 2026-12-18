use super::*;

use std::collections::HashSet;

struct Home {
    _home: tempfile::TempDir,
    dir: tempfile::TempDir,
}

impl Home {
    fn new() -> Self {
        let home = tempfile::tempdir().unwrap();
        crate::home::set_soromi_home(Some(home.path().to_path_buf()));
        Self {
            _home: home,
            dir: tempfile::tempdir().unwrap(),
        }
    }

    fn target(&self, agent: &str) -> Target {
        let provider = crate::providers::provider(agent).unwrap();
        let file = self.dir.path().join(format!("{agent}.conf"));
        Target::new(provider, "bookr", Vec::new(), Vec::new(), Some(file)).unwrap()
    }
}

fn remote(url: &str, transport: IntegrationTransport) -> IntegrationSpec {
    IntegrationSpec {
        transport,
        url: Some(url.into()),
        ..Default::default()
    }
}

fn http(url: &str) -> IntegrationSpec {
    remote(url, IntegrationTransport::Http)
}

fn item(target: &Target, name: &str) -> Integration {
    let items = list_cached(target).unwrap();
    items.into_iter().find(|item| item.name == name).unwrap()
}

fn text(target: &Target) -> String {
    store::text(&target.file).unwrap()
}

fn never(_: &Target, _: &str) -> Result<(), String> {
    panic!("not signed out of")
}

const RICH: &str = "{\n  \"mcpServers\": {\n    \"rich\": {\n      \"type\": \"http\",\n      \"url\": \"https://h/mcp?key=s3cret\",\n      \"headers\": {\"X\": \"s3cret\"},\n      \"timeout\": 1.50\n    }\n  },\n  \"other\": 1.10\n}";

#[test]
#[serial_test::serial]
fn off_and_on_again_loses_nothing_and_keeps_secrets_to_the_owner() {
    let home = Home::new();
    let target = home.target("claude");
    std::fs::write(&target.file, RICH).unwrap();

    set_enabled(&target, "rich", false).unwrap();
    assert!(!text(&target).contains("s3cret"));
    let off = item(&target, "rich");
    assert!(!off.enabled);
    assert_eq!(off.extras, ["timeout"]);
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let kept = crate::home::soromi_home().join("integrations.json");
        assert_eq!(
            std::fs::metadata(kept).unwrap().permissions().mode() & 0o777,
            0o600
        );
    }
    set_enabled(&target, "rich", true).unwrap();
    assert_eq!(text(&target), RICH);
    assert!(parked::of(&target.file).unwrap().is_empty());
}

#[test]
#[serial_test::serial]
fn what_is_listed_carries_no_secret() {
    let home = Home::new();
    let target = home.target("claude");
    std::fs::write(&target.file, RICH).unwrap();
    let mut local = IntegrationSpec {
        transport: IntegrationTransport::Stdio,
        command: Some("npx".into()),
        args: ["-y", "db", "--dsn", "postgres://u:s3cret@h/db"]
            .map(str::to_string)
            .to_vec(),
        ..Default::default()
    };
    local.env.insert("TOKEN".into(), "s3cret".into());
    add(&target, "db", &local).unwrap();
    let listed = serde_json::to_string(&list_cached(&target).unwrap()).unwrap();
    assert!(!listed.contains("s3cret"), "{listed}");
    let db = item(&target, "db");
    assert_eq!(db.env, ["TOKEN"]);
    assert!(db.args[3].hidden && !db.args[1].hidden);
}

#[test]
#[serial_test::serial]
fn an_edit_needs_the_entry_as_it_was_shown_and_works_on_one_kept_aside() {
    let home = Home::new();
    let target = home.target("claude");
    std::fs::write(&target.file, RICH).unwrap();
    let url = |url: &str| IntegrationEdit {
        url: Some(url.into()),
        ..Default::default()
    };
    let shown = item(&target, "rich").revision;
    edit(&target, "rich", &shown, &url("https://new/mcp")).unwrap();
    let after = text(&target);
    assert!(after.contains("https://new/mcp") && after.contains("\"timeout\": 1.50"));
    let stale = edit(&target, "rich", &shown, &url("https://other/mcp")).unwrap_err();
    assert!(stale.contains("changed meanwhile"), "{stale}");
    let shown = item(&target, "rich").revision;
    assert!(
        edit(&target, "rich", &shown, &url("ftp://x"))
            .unwrap_err()
            .contains("https://")
    );
    assert_eq!(text(&target), after);

    set_enabled(&target, "rich", false).unwrap();
    let shown = item(&target, "rich").revision;
    edit(&target, "rich", &shown, &url("https://aside/mcp")).unwrap();
    assert!(!text(&target).contains("rich"));
    set_enabled(&target, "rich", true).unwrap();
    assert_eq!(
        text(&target),
        after.replace("https://new/mcp", "https://aside/mcp")
    );
}

#[test]
#[serial_test::serial]
fn removing_signs_out_of_a_remote_one_while_it_is_still_there() {
    let home = Home::new();
    let target = home.target("claude");
    add(&target, "on", &http("https://h/mcp")).unwrap();
    add(&target, "off", &http("https://h/mcp")).unwrap();
    set_enabled(&target, "off", false).unwrap();
    for name in ["on", "off"] {
        let note = remove(&target, name, |target, name| {
            assert!(text(target).contains(&format!("\"{name}\"")));
            Ok(())
        });
        assert_eq!(note, Ok(None));
    }
    assert!(list_cached(&target).unwrap().is_empty());
    assert!(parked::of(&target.file).unwrap().is_empty());

    add(&target, "stuck", &http("https://h/mcp")).unwrap();
    let note = remove(&target, "stuck", |_, _| Err("no network".into())).unwrap();
    assert!(note.unwrap().contains("no network"));
    assert!(list_cached(&target).unwrap().is_empty());
    let local = IntegrationSpec {
        transport: IntegrationTransport::Stdio,
        command: Some("x".into()),
        ..Default::default()
    };
    add(&target, "local", &local).unwrap();
    assert_eq!(remove(&target, "local", never), Ok(None));
    assert_eq!(remove(&target, "local", never), Ok(None));
}

#[test]
#[serial_test::serial]
fn a_copy_brings_what_the_other_agent_takes_and_says_what_it_left() {
    let home = Home::new();
    let (from, to) = (home.target("claude"), home.target("codex"));
    std::fs::write(&from.file, RICH).unwrap();
    add(&from, "there", &http("https://theirs/mcp")).unwrap();
    add(
        &from,
        "old",
        &remote("https://x/sse", IntegrationTransport::Sse),
    )
    .unwrap();
    add(&from, "off", &http("https://off/mcp")).unwrap();
    set_enabled(&from, "off", false).unwrap();
    add(&to, "there", &http("https://mine/mcp")).unwrap();

    let note = copy(&from, &to, None).unwrap().unwrap();
    assert!(note.contains("doesn't take them: old."), "{note}");
    assert!(note.contains("being there already: there."), "{note}");
    assert!(
        note.contains("without some settings: rich (timeout)."),
        "{note}"
    );
    let names: Vec<String> = list_cached(&to)
        .unwrap()
        .into_iter()
        .map(|i| i.name)
        .collect();
    assert_eq!(names, ["there", "rich"]);
    assert!(text(&to).contains("https://mine/mcp"));

    set_enabled(&to, "rich", false).unwrap();
    assert!(!item(&to, "rich").enabled);
    let sse = add(
        &to,
        "s",
        &remote("https://x/sse", IntegrationTransport::Sse),
    );
    assert!(sse.unwrap_err().contains("Codex doesn't take"));
}

#[test]
#[serial_test::serial]
fn one_is_copied_by_name_with_its_secrets_or_not_at_all() {
    let home = Home::new();
    let (from, to) = (home.target("claude"), home.target("codex"));
    std::fs::write(&from.file, RICH).unwrap();
    add(
        &from,
        "old",
        &remote("https://x/sse", IntegrationTransport::Sse),
    )
    .unwrap();
    add(&from, "off", &http("https://off/mcp")).unwrap();
    set_enabled(&from, "off", false).unwrap();
    let copy = |name: &str| copy(&from, &to, Some(&[name.to_string()]));
    assert!(copy("rich").unwrap().unwrap().contains("timeout"));
    assert!(text(&to).contains("s3cret"));
    assert!(copy("rich").unwrap_err().contains("already has one"));
    assert!(copy("old").unwrap_err().contains("doesn't take old"));
    // One that is off is asked for all the same.
    assert_eq!(copy("off").unwrap(), None);
    assert_eq!(list_cached(&to).unwrap().len(), 2);
}

#[test]
#[serial_test::serial]
fn one_copied_to_the_same_agent_keeps_everything() {
    let home = Home::new();
    for agent in ["claude", "codex"] {
        let from = home.target(agent);
        let mut to = home.target(agent);
        to.file = home.dir.path().join(format!("{agent}-other.conf"));
        let whole = match agent {
            "claude" => RICH.to_string(),
            _ => "[mcp_servers.rich]\nurl = \"https://h\"\ntool_timeout_sec = 9\n".to_string(),
        };
        std::fs::write(&from.file, whole).unwrap();
        // One that is off comes over on.
        set_enabled(&from, "rich", false).unwrap();
        assert_eq!(copy(&from, &to, Some(&["rich".into()])).unwrap(), None);
        let (was, now) = (item(&from, "rich"), item(&to, "rich"));
        assert_eq!(was.extras, now.extras);
        assert!(!was.enabled && now.enabled && !now.extras.is_empty());
    }
}

#[test]
#[serial_test::serial]
fn a_client_to_sign_in_as_is_only_for_an_agent_that_can_be_told_it() {
    let home = Home::new();
    let mut spec = http("https://mcp.slack.com/mcp");
    spec.client = Some(soromi_protocol::IntegrationClient {
        client_id: "1.2".into(),
        callback_port: Some(3118),
    });
    add(&home.target("claude"), "slack", &spec).unwrap();
    let refused = add(&home.target("codex"), "slack", &spec).unwrap_err();
    assert!(refused.contains("Codex can't sign in"), "{refused}");
}

#[test]
#[serial_test::serial]
fn a_file_that_cannot_be_read_is_left_as_it_is() {
    let home = Home::new();
    for (agent, broken) in [("claude", "{ \"a\": "), ("codex", "a = = 1")] {
        let target = home.target(agent);
        std::fs::write(&target.file, broken).unwrap();
        assert!(list_cached(&target).is_err());
        assert!(add(&target, "x", &http("https://h/mcp")).is_err());
        assert!(set_enabled(&target, "x", false).is_err());
        assert!(remove(&target, "x", never).is_err());
        assert_eq!(text(&target), broken);
    }
    // Nor does a broken list of the ones kept aside get written over.
    let target = home.target("claude");
    std::fs::write(&target.file, RICH).unwrap();
    let kept = crate::home::soromi_home().join("integrations.json");
    std::fs::write(&kept, "{").unwrap();
    assert!(set_enabled(&target, "rich", false).is_err());
    assert_eq!(text(&target), RICH);
    assert_eq!(std::fs::read_to_string(kept).unwrap(), "{");
}

#[test]
#[serial_test::serial]
fn one_an_earlier_build_kept_aside_is_still_there() {
    let home = Home::new();
    let target = home.target("claude");
    crate::config::park_integration("claude/bookr", "linear", &http("https://l/mcp")).unwrap();
    assert!(!item(&target, "linear").enabled);
    assert!(crate::config::parked_integrations("claude/bookr").is_empty());
    set_enabled(&target, "linear", true).unwrap();
    assert!(item(&target, "linear").enabled);
}

#[test]
#[serial_test::serial]
fn a_projects_server_lends_nothing_to_the_accounts_of_the_same_name() {
    let home = Home::new();
    let target = home.target("claude");
    let saw = |cwd: &str, tools: &[&str]| {
        record_seen(
            &target.file,
            Path::new(cwd),
            vec![SeenServer {
                name: "pg".into(),
                status: IntegrationStatus::Connected,
                tools: tools.iter().map(|tool| tool.to_string()).collect(),
            }],
        )
    };
    std::fs::write(
        &target.file,
        r#"{"mcpServers":{"pg":{"command":"a"}},"projects":{"/w/p":{"mcpServers":{"pg":{"command":"b"}}}}}"#,
    )
    .unwrap();
    saw("/w/other", &["one"]);
    saw("/w/p", &["two", "three"]);
    let items = list_cached(&target).unwrap();
    assert_eq!(items.len(), 2);
    assert_eq!(items[0].scope, IntegrationScope::Account);
    assert_eq!(items[0].tools.as_deref(), Some(&["one".to_string()][..]));
    assert_eq!(items[1].scope, IntegrationScope::Project);
    assert_eq!(items[1].project.as_deref(), Some("/w/p"));
    assert_eq!(items[1].tools.as_ref().unwrap().len(), 2);
    let ids: HashSet<&str> = items.iter().map(|item| item.id.as_str()).collect();
    assert_eq!(ids.len(), 2);
}

#[tokio::test]
#[serial_test::serial]
async fn a_cli_that_is_not_there_is_said_and_the_list_still_shows() {
    let home = Home::new();
    let mut target = home.target("claude");
    target.command = "/nowhere/claude".into();
    add(&target, "x", &http("https://h/mcp")).unwrap();
    let listing = list(&target, true).await.unwrap();
    assert_eq!(listing.items.len(), 1);
    assert!(listing.note.unwrap().contains("isn't installed"));
}

#[test]
fn names_are_checked() {
    assert!(check_name("my.server_2-x").is_ok());
    for name in ["", "has space", "semi;colon", "--flag"] {
        assert!(check_name(name).is_err(), "{name}");
    }
}

#[test]
fn home_shows_as_a_tilde() {
    let home = dirs::home_dir().unwrap();
    assert_eq!(display_path(&home.join(".claude.json")), "~/.claude.json");
    assert_eq!(
        display_path(Path::new("/opt/config.toml")),
        "/opt/config.toml"
    );
}

/// The real Claude CLI and Soromi writing one file at once: neither loses what the other wrote.
/// Needs the `claude` command; a throwaway config dir. Run by hand with `--ignored`.
#[test]
#[ignore]
#[serial_test::serial]
fn claude_writing_at_the_same_time_loses_nothing() {
    let home = Home::new();
    let dir = home.dir.path().to_path_buf();
    let mut target = home.target("claude");
    target.file = dir.join(".claude.json");
    let theirs = |name: String| {
        std::process::Command::new("claude")
            .args(["mcp", "add", "-s", "user", &name, "--", "true"])
            .env("CLAUDE_CONFIG_DIR", &dir)
            .output()
            .unwrap()
    };
    theirs("first".into());
    let done = std::sync::atomic::AtomicBool::new(false);
    let ours = std::thread::scope(|scope| {
        let writers: Vec<_> = (0..3)
            .map(|w| {
                let theirs = &theirs;
                scope.spawn(move || (0..4).for_each(|n| drop(theirs(format!("theirs-{w}-{n}")))))
            })
            .collect();
        let (done, target) = (&done, &target);
        let mine = scope.spawn(move || {
            let mut n = 0;
            while !done.load(Ordering::Relaxed) {
                add(target, &format!("ours-{n}"), &http("https://h/mcp")).unwrap();
                set_enabled(target, "ours-0", n % 2 == 0).unwrap();
                n += 1;
                std::thread::sleep(Duration::from_millis(15));
            }
            n
        });
        writers
            .into_iter()
            .for_each(|writer| writer.join().unwrap());
        done.store(true, Ordering::Relaxed);
        mine.join().unwrap()
    });
    let names: HashSet<String> = list_cached(&target)
        .unwrap()
        .into_iter()
        .filter(|item| item.scope == IntegrationScope::Account)
        .map(|item| item.name)
        .collect();
    println!("{ours} of ours, {} in all", names.len());
    assert!(names.contains("first"));
    for w in 0..3 {
        for n in 0..4 {
            assert!(
                names.contains(&format!("theirs-{w}-{n}")),
                "theirs-{w}-{n} was lost"
            );
        }
    }
    for n in 0..ours {
        assert!(names.contains(&format!("ours-{n}")), "ours-{n} was lost");
    }
}

/// What this computer's own agents would list, names only: reads them, changing nothing. Run by
/// hand with `--ignored --nocapture`.
#[tokio::test]
#[ignore]
#[serial_test::serial]
async fn what_this_computer_lists() {
    let home = Home::new();
    let accounts = dirs::home_dir().unwrap();
    for (agent, var, dir) in [
        ("claude", "CLAUDE_CONFIG_DIR", None),
        (
            "claude",
            "CLAUDE_CONFIG_DIR",
            std::env::var("LIST_CLAUDE_DIR").ok(),
        ),
        ("codex", "CODEX_HOME", None),
    ] {
        let mut env: Vec<(String, String)> = std::env::vars().filter(|(k, _)| k != var).collect();
        env.extend(dir.map(|dir| (var.to_string(), dir)));
        let provider = crate::providers::provider(agent).unwrap();
        let target = Target::new(provider, "x", env, vec![accounts.clone()], None).unwrap();
        println!("== {agent} {}", target.display_path());
        let before = text(&target);
        let listing = list(&target, true).await.unwrap();
        for item in listing.items {
            println!(
                "{:?} {} {:?} {:?} on={} {:?}",
                item.scope, item.name, item.project, item.status, item.enabled, item.error
            );
        }
        println!(
            "note: {:?}, file untouched: {}",
            listing.note,
            before == text(&target)
        );
    }
    drop(home);
}
