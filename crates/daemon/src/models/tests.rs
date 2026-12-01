use std::os::unix::fs::PermissionsExt;

use super::*;
use crate::providers::FoundModel;

fn option(value: Option<&str>, label: &str, context_limit: u32) -> ModelOption {
    ModelOption {
        value: value.map(String::from),
        label: label.to_string(),
        description: format!("{label}, as Soromi knew it"),
        effort: false,
        context_limit,
    }
}

fn found(value: &str, label: &str, efforts: &[&str], context_limit: Option<u32>) -> FoundModel {
    FoundModel {
        value: value.to_string(),
        label: label.to_string(),
        description: format!("{label}, as the agent says"),
        efforts: efforts.iter().map(|e| e.to_string()).collect(),
        context_limit,
    }
}

fn own() -> ProviderModels {
    ProviderModels {
        models: vec![
            option(None, "Default", 1_000_000),
            option(Some("claude-opus-4-8[1m]"), "Opus 4.8", 1_000_000),
            option(Some("fable"), "Fable", 1_000_000),
            option(Some("haiku"), "Haiku", 200_000),
        ],
        effort_levels: vec!["low".into(), "high".into()],
        effort_labels: crate::providers::effort_labels(&[("low", "Low"), ("high", "High")]),
        default_effort: "high".into(),
        carries_conversation: true,
        listed_by: None,
        refreshed_at: None,
    }
}

#[test]
fn what_the_agent_lists_is_laid_over_soromis_own_list() {
    let listed = Listed {
        refreshed_at: 1_700_000_000,
        found: FoundModels {
            listed_by: "Claude Code 2.1.310".into(),
            models: vec![
                found("opus", "Opus", &["low", "high"], None),
                found(
                    "claude-fable-5-1[1m]",
                    "Fable",
                    &["low", "high", "max"],
                    Some(1_000_000),
                ),
                found("haiku", "Haiku", &["low"], None),
            ],
        },
    };

    let merged = merge(own(), &listed);

    let labels: Vec<&str> = merged.models.iter().map(|m| m.label.as_str()).collect();
    // Soromi's default first, the agent's in its order, then an older one only Soromi lists.
    assert_eq!(labels, ["Default", "Opus", "Fable", "Haiku", "Opus 4.8"]);
    let haiku = &merged.models[3];
    assert_eq!(haiku.description, "Haiku, as the agent says");
    assert!(haiku.effort);
    // A window nobody says: the one Soromi knew for it, else the smallest it knows.
    assert_eq!(haiku.context_limit, 200_000);
    assert_eq!(merged.models[1].context_limit, 200_000);
    assert_eq!(
        merged.models[2].value.as_deref(),
        Some("claude-fable-5-1[1m]")
    );
    // A new effort joins the ladder, with a label.
    assert_eq!(merged.effort_levels, ["low", "high", "max"]);
    assert_eq!(merged.effort_labels["max"], "Max");
    assert_eq!(merged.listed_by.as_deref(), Some("Claude Code 2.1.310"));
    assert_eq!(merged.refreshed_at, Some(1_700_000_000));
    assert!(merged.carries_conversation);
}

/// A stand-in for an agent, at `<dir>/<name>`, that runs `body`.
fn agent(dir: &Path, name: &str, body: &str) {
    let path = dir.join(name);
    std::fs::write(&path, format!("#!/bin/sh\n{body}\n")).unwrap();
    std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o755)).unwrap();
}

/// A stand-in for Claude that answers the question, noting in `<dir>/asked-in` which folder it
/// was asked in, and would then go on running.
fn claude_answers(dir: &Path) -> String {
    format!(
        "read question\necho \"$CLAUDE_CONFIG_DIR\" > {}/asked-in\n{CLAUDE_ANSWER}",
        dir.display()
    )
}

const CLAUDE_ANSWER: &str = r#"echo '{"type":"system","subtype":"init"}'
echo '{"type":"control_response","response":{"response":{"claude_code_version":"9.9.9","models":[{"value":"opus","displayName":"Opus","description":"Opus 9","supportsEffort":true,"supportedEffortLevels":["low","high"]}]}}}'
sleep 60"#;

#[tokio::test]
async fn an_agent_is_asked_in_its_folder_and_stopped_once_it_has_said() {
    let bin = tempfile::tempdir().unwrap();
    agent(bin.path(), "claude", &claude_answers(bin.path()));
    let folder = tempfile::tempdir().unwrap();
    let claude = providers::provider("claude").unwrap();
    let probe = claude.models_probe().unwrap();

    let started = std::time::Instant::now();
    let path = bin.path().to_string_lossy().into_owned();
    let found = ask(claude, &probe, folder.path(), Some(&path))
        .await
        .unwrap();

    assert!(started.elapsed() < Duration::from_secs(10));
    assert_eq!(found.listed_by, "Claude Code 9.9.9");
    assert_eq!(found.models[0].value, "opus");
    let asked_in = std::fs::read_to_string(bin.path().join("asked-in")).unwrap();
    assert_eq!(asked_in.trim(), folder.path().to_string_lossy());
}

#[tokio::test]
async fn an_agent_that_is_not_installed_says_so() {
    let empty = tempfile::tempdir().unwrap();
    let claude = providers::provider("claude").unwrap();
    let path = empty.path().to_string_lossy().into_owned();

    let error = ask(
        claude,
        &claude.models_probe().unwrap(),
        empty.path(),
        Some(&path),
    )
    .await
    .unwrap_err();

    assert!(error.contains("isn't installed"), "{error}");
}

#[tokio::test]
#[serial_test::serial]
async fn a_refresh_is_kept_and_told_and_one_agent_failing_keeps_its_list() {
    let home = tempfile::tempdir().unwrap();
    crate::home::set_soromi_home(Some(home.path().to_path_buf()));
    let bin = tempfile::tempdir().unwrap();
    agent(bin.path(), "claude", &claude_answers(bin.path()));
    agent(bin.path(), "codex", "echo 'not a catalog'");
    let path = bin.path().to_string_lossy().into_owned();

    let models = ModelsService::new(Some(path));
    let before = models.catalogs();
    assert_eq!(before["claude"].listed_by, None);
    let mut told = models.subscribe();

    let failed = models.refresh().await;

    assert_eq!(failed.len(), 1);
    assert_eq!(failed[0].provider, "codex");
    assert!(told.try_recv().is_ok());
    let after = models.catalogs();
    assert_eq!(
        after["claude"].listed_by.as_deref(),
        Some("Claude Code 9.9.9")
    );
    assert!(
        after["claude"]
            .models
            .iter()
            .any(|m| m.description == "Opus 9")
    );
    assert_eq!(after["codex"], before["codex"]);

    // Kept for the next start.
    let again = ModelsService::new(None);
    assert_eq!(again.catalogs()["claude"], after["claude"]);

    crate::home::set_soromi_home(None);
}

/// Asks the agents installed on this computer, as the Refresh button does. Needs them installed:
/// `cargo test -p soromi-daemon --lib -- --ignored real_agents --nocapture`.
#[tokio::test]
#[ignore]
#[serial_test::serial]
async fn the_real_agents_say_which_models_they_offer() {
    let home = tempfile::tempdir().unwrap();
    crate::home::set_soromi_home(Some(home.path().to_path_buf()));
    let models = ModelsService::new(None);

    let failed = models.refresh().await;

    for (provider, catalog) in models.catalogs() {
        println!("{provider}: {:?}", catalog.listed_by);
        for model in &catalog.models {
            println!(
                "  {:?} {} · {} ({})",
                model.value, model.label, model.description, model.context_limit
            );
        }
        println!("  efforts {:?}", catalog.effort_levels);
    }
    assert!(failed.is_empty(), "{failed:?}");
    crate::home::set_soromi_home(None);
}
