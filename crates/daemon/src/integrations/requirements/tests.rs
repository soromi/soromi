use std::os::unix::fs::PermissionsExt;
use std::sync::mpsc;

use super::recipes::{How, Install, Probe, SignIn};
use super::*;

/// A home with a bin folder of its own, and the environment that only finds what is in it.
struct Machine {
    home: tempfile::TempDir,
}

impl Machine {
    fn new() -> Self {
        let home = tempfile::tempdir().unwrap();
        std::fs::create_dir(home.path().join("bin")).unwrap();
        Self { home }
    }

    fn put(&self, at: &str, script: &str) {
        let path = self.home.path().join(at);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(&path, format!("#!/bin/sh\n{script}\n")).unwrap();
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o755)).unwrap();
    }

    fn env(&self) -> Env {
        let home = self.home.path().to_string_lossy().into_owned();
        vec![
            ("PATH".to_string(), format!("{home}/bin:/usr/bin:/bin")),
            ("HOME".to_string(), home),
        ]
    }
}

fn signed_in(said: &str) -> Option<bool> {
    said.trim().parse().ok()
}

const EVERYWHERE: &[Os] = &[Os::Macos, Os::Linux, Os::Windows];

/// A recipe for a program of the test's own; each test its own, since one runs at a time.
macro_rules! recipe {
    ($id:literal, $($install:expr),*) => {{
        static RECIPE: Recipe = Recipe {
            id: $id,
            name: "Tool",
            about: "",
            on: EVERYWHERE,
            program: "soromi-test-tool",
            probe: None,
            dirs: &["~/.tool/bin"],
            env: &[("TOOL_QUIET", "1")],
            installs: &[$(Install {
                id: "way",
                label: "Way",
                on: EVERYWHERE,
                needs: Some(("soromi-test-manager", "Manager")),
                how: $install,
            }),*],
            sign_in: Some(SignIn {
                args: &["login"],
                status_args: &["status"],
                signed_in,
                page_after: "Open this",
                code_after: "Code:",
            }),
            docs: "https://example.com",
        };
        &RECIPE
    }};
}

async fn run(
    recipe: &'static Recipe,
    action: RequirementAction,
    program: &str,
    args: &[&str],
    env: &Env,
    limit: Duration,
) -> (Ended, Vec<RequirementStep>) {
    let (tx, rx) = mpsc::channel();
    let args: Vec<String> = args.iter().map(|arg| arg.to_string()).collect();
    let say = move |message| {
        if let ServerMessage::RequirementStep { step, .. } = message {
            tx.send(step).unwrap();
        }
    };
    let ended = follow(recipe, action, program, &args, env, limit, &say).await;
    drop(say);
    (ended, rx.iter().collect())
}

const SOON: Duration = Duration::from_secs(20);

#[tokio::test]
async fn one_is_found_on_the_path_by_name_and_elsewhere_by_where_it_is() {
    let recipe = recipe!("t-found", How::Page("https://example.com"));
    let machine = Machine::new();
    assert!(stand(recipe, &machine.env()).await.command.is_none());

    machine.put(".tool/bin/soromi-test-tool", "echo false");
    let aside = stand(recipe, &machine.env()).await;
    let path = machine.home.path().join(".tool/bin/soromi-test-tool");
    assert_eq!(aside.command.as_deref(), path.to_str());
    assert_eq!(aside.signed_in, Some(false));

    machine.put("bin/soromi-test-tool", "echo true");
    let named = stand(recipe, &machine.env()).await;
    assert_eq!(named.command.as_deref(), Some("soromi-test-tool"));
    assert_eq!(named.signed_in, Some(true));
}

#[tokio::test]
async fn one_that_is_there_but_of_no_use_is_not_there_and_one_for_another_system_does_not_apply() {
    static PROBED: Recipe = Recipe {
        id: "t-probe",
        name: "Tool",
        about: "",
        on: EVERYWHERE,
        program: "soromi-test-tool",
        probe: Some(Probe {
            args: &["-p"],
            ok: |said| said.trim() == "good",
        }),
        dirs: &[],
        env: &[],
        installs: &[],
        sign_in: None,
        docs: "https://example.com",
    };
    static ELSEWHERE: Recipe = Recipe {
        id: "t-elsewhere",
        name: "Tool",
        about: "",
        on: &[],
        program: "soromi-test-tool",
        probe: None,
        dirs: &[],
        env: &[],
        installs: &[],
        sign_in: None,
        docs: "https://example.com",
    };
    let machine = Machine::new();
    machine.put("bin/soromi-test-tool", "echo bad");
    let useless = stand(&PROBED, &machine.env()).await;
    assert_eq!((useless.applies, useless.command), (true, None));
    machine.put("bin/soromi-test-tool", "[ \"$1\" = -p ] && echo good");
    assert!(stand(&PROBED, &machine.env()).await.command.is_some());
    let elsewhere = stand(&ELSEWHERE, &machine.env()).await;
    assert_eq!((elsewhere.applies, elsewhere.command), (false, None));
}

#[tokio::test]
async fn a_way_that_goes_through_something_missing_says_what() {
    let recipe = recipe!(
        "t-needs",
        How::Command(&["soromi-test-manager", "add", "tool"])
    );
    let machine = Machine::new();
    let without = stand(recipe, &machine.env()).await;
    assert_eq!(without.installs[0].missing.as_deref(), Some("Manager"));
    assert_eq!(
        without.installs[0].command.as_deref(),
        Some("soromi-test-manager add tool")
    );
    machine.put("bin/soromi-test-manager", "");
    let with = stand(recipe, &machine.env()).await;
    assert_eq!(with.installs[0].missing, None);
}

#[tokio::test]
async fn what_an_install_prints_is_told_as_it_goes() {
    let recipe = recipe!("t-lines", How::Page("https://example.com"));
    let machine = Machine::new();
    let script = "echo one; printf '\\033[1mtwo\\033[0m\\n'; exit 3";
    let action = RequirementAction::Install;
    let (ended, steps) = run(recipe, action, "sh", &["-c", script], &machine.env(), SOON).await;
    let Ended::Done(false, said) = ended else {
        panic!("it ended some other way")
    };
    assert_eq!(said, ["one", "two"]);
    let line = |line: &str| RequirementStep::Running {
        action,
        line: Some(line.to_string()),
    };
    assert!(steps.contains(&line("one")), "{steps:?}");
    // Nothing is left going on.
    assert_eq!(stand(recipe, &machine.env()).await.step, None);
}

#[tokio::test]
async fn a_sign_in_says_its_page_and_code() {
    let recipe = recipe!("t-code", How::Page("https://example.com"));
    let machine = Machine::new();
    let script = "echo 'Docs: https://example.com/docs'; echo 'i Open this URL:'; echo 'i   https://example.com/a?b=1&c=2'; echo 'i   Code: ABCD-1234'; sleep 0.3";
    let action = RequirementAction::SignIn;
    let (ended, steps) = run(recipe, action, "sh", &["-c", script], &machine.env(), SOON).await;
    assert!(matches!(ended, Ended::Done(true, _)));
    let page = |code: Option<&str>| RequirementStep::Page {
        url: "https://example.com/a?b=1&c=2".to_string(),
        code: code.map(str::to_string),
    };
    assert!(steps.contains(&page(None)), "{steps:?}");
    // A link in its banner is not the page.
    assert!(!format!("{steps:?}").contains("docs"), "{steps:?}");
    assert!(steps.contains(&page(Some("ABCD-1234"))), "{steps:?}");
}

#[tokio::test]
async fn stopping_one_ends_all_it_started_and_only_one_runs_at_a_time() {
    let recipe = recipe!("t-stop", How::Page("https://example.com"));
    let machine = Machine::new();
    let mark = machine.home.path().join("late");
    let script = format!("(sleep 2; touch '{}') & echo started; wait", mark.display());
    let action = RequirementAction::Install;
    let env = machine.env();
    let running = {
        let env = env.clone();
        tokio::spawn(async move { run(recipe, action, "sh", &["-c", &script], &env, SOON).await })
    };
    tokio::time::sleep(Duration::from_millis(600)).await;
    let (second, _) = run(recipe, action, "sh", &["-c", "true"], &env, SOON).await;
    assert!(matches!(second, Ended::Busy));
    cancel("t-stop");
    let (ended, _) = running.await.unwrap();
    assert!(matches!(ended, Ended::Stopped));
    tokio::time::sleep(Duration::from_millis(2200)).await;
    assert!(!mark.exists(), "what it started went on");
}

#[tokio::test]
async fn one_that_never_ends_is_stopped() {
    let recipe = recipe!("t-late", How::Page("https://example.com"));
    let machine = Machine::new();
    let limit = Duration::from_millis(300);
    let action = RequirementAction::Install;
    let (ended, _) = run(recipe, action, "sleep", &["30"], &machine.env(), limit).await;
    assert!(matches!(ended, Ended::Late));
}

#[tokio::test]
async fn only_what_a_recipe_has_is_run() {
    let machine = Machine::new();
    for (id, way) in [
        ("revyl", "sudo rm -rf /"),
        ("nothing", "brew"),
        ("docker", "page"),
    ] {
        let (tx, rx) = mpsc::channel();
        install(id, way, &machine.env(), move |message| {
            tx.send(message).unwrap()
        })
        .await;
        let steps: Vec<ServerMessage> = rx.iter().collect();
        assert!(
            matches!(
                steps.as_slice(),
                [ServerMessage::RequirementStep {
                    step: RequirementStep::Failed { .. },
                    ..
                }]
            ),
            "{id} {way}: {steps:?}"
        );
    }
}

/// Runs Revyl's real installer, then its real sign-in as far as the page it asks to be opened, in
/// a home of the test's own. It downloads and runs their program, so only where that is fine (a
/// container); run by hand with `--ignored --nocapture`.
#[tokio::test]
#[ignore]
async fn revyls_own_installer_and_sign_in_run() {
    let machine = Machine::new();
    let env = machine.env();
    let ids = ["revyl".to_string()];
    let before = check(&ids, &env).await;
    println!("{before:#?}");
    assert_eq!(before[0].command, None);

    let (tx, rx) = mpsc::channel();
    install("revyl", "script", &env, move |message| {
        tx.send(message).unwrap()
    })
    .await;
    let steps: Vec<ServerMessage> = rx.iter().collect();
    println!("{steps:#?}");
    assert!(matches!(
        steps.last(),
        Some(ServerMessage::RequirementStep {
            step: RequirementStep::Done { .. },
            ..
        })
    ));
    // Nothing of the person's shell settings was written.
    for rc in [".profile", ".bashrc", ".bash_profile", ".zshrc"] {
        assert!(!machine.home.path().join(rc).exists(), "{rc} was written");
    }

    let after = check(&ids, &env).await;
    println!("{after:#?}");
    assert_eq!(after[0].signed_in, Some(false));
    let program = after[0].command.clone().unwrap();
    assert!(program.ends_with("/.revyl/bin/revyl"), "{program}");

    let (tx, rx) = mpsc::channel();
    let signing = {
        let env = env.clone();
        tokio::spawn(async move {
            sign_in("revyl", &env, move |message| {
                let _ = tx.send(message);
            })
            .await
        })
    };
    tokio::time::sleep(Duration::from_secs(12)).await;
    cancel("revyl");
    signing.await.unwrap();
    let steps: Vec<ServerMessage> = rx.iter().collect();
    println!("{steps:#?}");
    let page = steps.iter().find_map(|message| match message {
        ServerMessage::RequirementStep {
            step:
                RequirementStep::Page {
                    url,
                    code: Some(code),
                },
            ..
        } => Some((url.clone(), code.clone())),
        _ => None,
    });
    // The page is this request's own, not a link of the banner's.
    let (url, code) = page.expect("a page and a code");
    assert!(url.contains(&code), "{url} is not {code}'s");

    // The server an agent would start answers, and says its tools.
    let ask = concat!(
        r#"{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"t","version":"1"}}}"#,
        "\n",
        r#"{"jsonrpc":"2.0","method":"notifications/initialized"}"#,
        "\n",
        r#"{"jsonrpc":"2.0","id":2,"method":"tools/list"}"#,
        "\n"
    );
    let line = format!("(printf '%s' '{ask}'; sleep 8) | '{program}' mcp serve --tool-profile dev");
    let said = output(Path::new("/bin/sh"), &["-c", &line], &env)
        .await
        .unwrap();
    let names: Vec<&str> = said
        .split("\"name\":\"")
        .skip(1)
        .filter_map(|rest| rest.split('"').next())
        .collect();
    println!("{names:?}");
    assert!(names.len() > 1, "{said}");
}

/// What this computer has, for looking at: run by hand with `--ignored --nocapture`.
#[tokio::test]
#[ignore]
async fn what_this_computer_has() {
    let ids: Vec<String> = super::recipes::RECIPES
        .iter()
        .map(|recipe| recipe.id.to_string())
        .collect();
    for one in check(&ids, &crate::system::child_env()).await {
        let ways: Vec<_> = one
            .installs
            .iter()
            .map(|way| (&way.id, &way.missing))
            .collect();
        println!("{} applies={} {:?} {ways:?}", one.id, one.applies, one.path);
    }
}
