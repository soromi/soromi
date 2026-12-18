//! The model each login (an agent under an account) starts with when a session names none, kept in
//! the agent's own file (`Provider::saved_model`), so a terminal session gets it too. Settings >
//! Accounts reads and changes it here.

use soromi_protocol::{AgentAccount, SavedModel};

use crate::integrations::{display_path, store};
use crate::providers::{self, Provider};
use crate::workspaces::service::provider_config_dir;

/// How long a model name may be.
const LONGEST: usize = 120;

/// What each login starts with, for the agents that keep such a setting; the others are left out.
pub fn saved_models(logins: &[AgentAccount]) -> Vec<SavedModel> {
    logins
        .iter()
        .filter_map(|login| {
            let provider = providers::provider(&login.agent)?;
            Some(read(provider, &login.id))
        })
        .collect()
}

/// Sets what a login starts new sessions with (`None`: the agent's built-in default), and says
/// what it is now.
pub fn set_saved_model(
    agent: &str,
    account: &str,
    model: Option<&str>,
) -> anyhow::Result<SavedModel> {
    let provider = providers::provider(agent)
        .ok_or_else(|| anyhow::anyhow!("Soromi doesn't know an agent called \"{agent}\""))?;
    let saved = provider
        .saved_model()
        .ok_or_else(|| anyhow::anyhow!("{agent} has no default model Soromi can set"))?;
    let model = model.map(str::trim).filter(|model| !model.is_empty());
    if let Some(model) = model {
        anyhow::ensure!(
            model.len() <= LONGEST && model.chars().all(allowed),
            "\"{model}\" isn't a model name"
        );
    }
    let file = saved.file(&provider_config_dir(account, provider));
    store::update(&file, saved.locks(), |text| {
        if saved.read(text)?.as_deref() == model {
            return Ok(None);
        }
        saved.write(text, model).map(Some)
    })
    .map_err(|error| anyhow::anyhow!("Couldn't change {}: {error:#}", display_path(&file)))?;
    Ok(read(provider, account))
}

fn read(provider: &dyn Provider, account: &str) -> SavedModel {
    let mut told = SavedModel {
        agent: provider.key().to_string(),
        account: account.to_string(),
        model: None,
        file: String::new(),
        error: None,
    };
    let Some(saved) = provider.saved_model() else {
        return told;
    };
    let file = saved.file(&provider_config_dir(account, provider));
    told.file = display_path(&file);
    match store::text(&file).and_then(|text| saved.read(&text)) {
        Ok(model) => told.model = model,
        Err(error) => told.error = Some(format!("Couldn't read {}: {error:#}", told.file)),
    }
    told
}

/// What a model name is made of: the ids and aliases agents take (`claude-opus-4-8[1m]`,
/// `gpt-5.6-terra`, `us.anthropic.claude…`).
fn allowed(c: char) -> bool {
    c.is_ascii_alphanumeric() || "-_.:/@[]".contains(c)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[serial_test::serial]
    fn a_login_s_model_is_set_read_and_taken_out() {
        let home = tempfile::tempdir().unwrap();
        crate::home::set_soromi_home(Some(home.path().to_path_buf()));
        let claude = tempfile::tempdir().unwrap();
        let profile = soromi_protocol::AccountProfile {
            name: "work".into(),
            providers: [(
                "claude".to_string(),
                soromi_protocol::ProviderConfig {
                    env: None,
                    config_dir: Some(claude.path().to_string_lossy().into_owned()),
                },
            )]
            .into_iter()
            .collect(),
        };
        crate::accounts::store::FileAccountManager
            .save(&profile)
            .unwrap();
        let settings = claude.path().join("settings.json");
        std::fs::write(&settings, "{\n  \"theme\": \"dark\"\n}\n").unwrap();
        let login = AgentAccount {
            id: "work".into(),
            agent: "claude".into(),
        };

        assert_eq!(saved_models(std::slice::from_ref(&login))[0].model, None);
        let told = set_saved_model("claude", "work", Some("claude-opus-5-5[1m]")).unwrap();
        assert_eq!(told.model.as_deref(), Some("claude-opus-5-5[1m]"));
        let text = std::fs::read_to_string(&settings).unwrap();
        assert!(text.contains("\"theme\": \"dark\""));
        assert!(text.contains("\"model\": \"claude-opus-5-5[1m]\""));

        assert!(set_saved_model("claude", "work", Some("opus; rm -rf /")).is_err());
        assert!(set_saved_model("bash", "work", Some("x")).is_err());

        let told = set_saved_model("claude", "work", None).unwrap();
        assert_eq!(told.model, None);
        assert!(
            !std::fs::read_to_string(&settings)
                .unwrap()
                .contains("model")
        );

        crate::home::set_soromi_home(None);
    }
}
