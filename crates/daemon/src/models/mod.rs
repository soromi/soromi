//! The models each agent offers, for the composer's picker. Soromi carries a list of its own for
//! each (`Provider::model_catalog`). Asked to (`refresh`), it has every installed agent say which
//! models it offers now and keeps the answers in `<SOROMI_HOME>/models.json`, so a model released
//! since Soromi's list was written shows up, and stays listed after a restart.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use soromi_protocol::{ModelOption, ModelsRefreshFailure, ProviderModels};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::sync::broadcast;

use crate::accounts::resolver::expand_home;
use crate::accounts::store::FileAccountManager;
use crate::home::soromi_home;
use crate::providers::{self, FoundModels, ModelsProbe, Provider};

/// How long an agent has to say which models it offers.
const ANSWER_LIMIT: Duration = Duration::from_secs(30);
/// How much of what an agent prints is kept to read once it ends.
const OUTPUT_CAP: usize = 4 * 1024 * 1024;

/// What an agent last said it offers, and when.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Listed {
    refreshed_at: u32,
    #[serde(flatten)]
    found: FoundModels,
}

pub struct ModelsService {
    file: PathBuf,
    /// By provider key.
    listed: Mutex<HashMap<String, Listed>>,
    /// The PATH agents are started with, as sessions are.
    path: Option<String>,
    changes: broadcast::Sender<()>,
    /// One refresh at a time: a second asks again once the first is done.
    refreshing: tokio::sync::Mutex<()>,
}

impl ModelsService {
    pub fn new(path: Option<String>) -> Arc<Self> {
        let file = soromi_home().join("models.json");
        let listed = std::fs::read_to_string(&file)
            .ok()
            .and_then(|raw| serde_json::from_str(&raw).ok())
            .unwrap_or_default();
        Arc::new(Self {
            file,
            listed: Mutex::new(listed),
            path,
            changes: broadcast::channel(8).0,
            refreshing: tokio::sync::Mutex::new(()),
        })
    }

    /// Every provider's catalog, by provider key: Soromi's own, with what the agent last said it
    /// offers laid over it. Providers with no picker are left out.
    pub fn catalogs(&self) -> HashMap<String, ProviderModels> {
        let listed = self.listed.lock().unwrap();
        providers::all()
            .filter_map(|provider| {
                let own = provider.model_catalog()?;
                let catalog = match listed.get(provider.key()) {
                    Some(listed) => merge(own, listed),
                    None => own,
                };
                Some((provider.key().to_string(), catalog))
            })
            .collect()
    }

    /// Told each time the catalogs change.
    pub fn subscribe(&self) -> broadcast::Receiver<()> {
        self.changes.subscribe()
    }

    /// Asks every installed agent with a picker which models it offers now. One that can't say
    /// keeps the list it had, and is named in what this returns.
    pub async fn refresh(&self) -> Vec<ModelsRefreshFailure> {
        let _one = self.refreshing.lock().await;
        let mut failed = Vec::new();
        let mut changed = false;
        for provider in providers::all() {
            let (Some(probe), Some(_)) = (provider.models_probe(), provider.model_catalog()) else {
                continue;
            };
            let answer = ask(
                provider,
                &probe,
                &config_dir(provider),
                self.path.as_deref(),
            )
            .await;
            match answer {
                Ok(found) if !found.models.is_empty() => {
                    let listed = Listed {
                        refreshed_at: now(),
                        found,
                    };
                    self.listed
                        .lock()
                        .unwrap()
                        .insert(provider.key().to_string(), listed);
                    changed = true;
                }
                Ok(_) => failed.push(ModelsRefreshFailure {
                    provider: provider.key().to_string(),
                    message: format!("{} listed no models.", provider.command()),
                }),
                Err(message) => failed.push(ModelsRefreshFailure {
                    provider: provider.key().to_string(),
                    message,
                }),
            }
        }
        if changed {
            self.save();
            let _ = self.changes.send(());
        }
        failed
    }

    fn save(&self) {
        let Ok(raw) = serde_json::to_string_pretty(&*self.listed.lock().unwrap()) else {
            return;
        };
        let partial = self.file.with_extension("json.partial");
        if let Some(dir) = self.file.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        if std::fs::write(&partial, raw).is_ok() {
            let _ = std::fs::rename(&partial, &self.file);
        }
    }
}

/// Soromi's own list with what the agent said laid over it: Soromi's "Default" first, then the
/// agent's models in its order, then the ones Soromi lists that the agent no longer does (older
/// models it still runs when asked for by name). A model the agent lists in place of one of
/// Soromi's, by name or by label, takes its place.
fn merge(own: ProviderModels, listed: &Listed) -> ProviderModels {
    let found = &listed.found.models;
    let same = |model: &ModelOption, value: &str, label: &str| {
        model.value.as_deref() == Some(value) || model.label.eq_ignore_ascii_case(label)
    };
    // The smallest window Soromi knows for this agent, for a model nobody says the window of:
    // the context meter then fills early rather than late.
    let smallest = own.models.iter().map(|model| model.context_limit).min();

    let mut models: Vec<ModelOption> = own
        .models
        .iter()
        .filter(|model| model.value.is_none())
        .cloned()
        .collect();
    for model in found {
        let known = own
            .models
            .iter()
            .find(|own| own.value.is_some() && same(own, &model.value, &model.label));
        models.push(ModelOption {
            value: Some(model.value.clone()),
            label: model.label.clone(),
            description: model.description.clone(),
            effort: !model.efforts.is_empty(),
            context_limit: model
                .context_limit
                .or(known.map(|own| own.context_limit))
                .or(smallest)
                .unwrap_or(200_000),
        });
    }
    models.extend(
        own.models
            .iter()
            .filter(|own| {
                own.value.is_some()
                    && !found
                        .iter()
                        .any(|model| same(own, &model.value, &model.label))
            })
            .cloned(),
    );

    let mut effort_levels = own.effort_levels.clone();
    for level in found.iter().flat_map(|model| &model.efforts) {
        if !effort_levels.contains(level) {
            effort_levels.push(level.clone());
        }
    }
    let mut effort_labels = own.effort_labels.clone();
    for level in &effort_levels {
        effort_labels
            .entry(level.clone())
            .or_insert_with(|| title(level));
    }

    ProviderModels {
        models,
        effort_levels,
        effort_labels,
        listed_by: Some(listed.found.listed_by.clone()),
        refreshed_at: Some(listed.refreshed_at),
        ..own
    }
}

fn title(word: &str) -> String {
    let mut chars = word.chars();
    match chars.next() {
        Some(first) => first.to_uppercase().chain(chars).collect(),
        None => String::new(),
    }
}

/// The folder the agent is asked from: an account's own login, so the list is what an account
/// is offered (the first account with one), or else this computer's.
fn config_dir(provider: &dyn Provider) -> PathBuf {
    let home = dirs::home_dir().unwrap_or_default();
    FileAccountManager
        .list()
        .iter()
        .find_map(|profile| profile.providers.get(provider.key())?.config_dir.clone())
        .map(|dir| PathBuf::from(expand_home(&dir, &home.to_string_lossy())))
        .or_else(|| {
            std::env::var(provider.config_env_var())
                .ok()
                .map(PathBuf::from)
        })
        .unwrap_or_else(|| home.join(provider.default_config_dir()))
}

/// Runs the agent as its probe says and reads which models it offers. It is stopped as soon as it
/// has said, or once it has had long enough.
async fn ask(
    provider: &dyn Provider,
    probe: &ModelsProbe,
    config_dir: &Path,
    path: Option<&str>,
) -> Result<FoundModels, String> {
    let program = provider.command();
    let mut command = tokio::process::Command::new(program);
    command
        .args(probe.args)
        // Nowhere in particular: no project's settings apply to the question.
        .current_dir(std::env::temp_dir())
        .envs(crate::system::child_env())
        .env(provider.config_env_var(), config_dir)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true);
    if let Some(path) = path {
        command.env("PATH", path);
    }
    let mut child = command.spawn().map_err(|error| match error.kind() {
        std::io::ErrorKind::NotFound => {
            format!("{program} isn't installed, or isn't on the PATH Soromi starts agents with.")
        }
        _ => format!("Couldn't start {program}: {error}"),
    })?;

    // Kept open until it has answered: a headless session whose input ends may stop before it
    // says anything.
    let mut input = child.stdin.take();
    match (probe.input, input.as_mut()) {
        (Some(line), Some(stdin)) => {
            let written = stdin.write_all(format!("{line}\n").as_bytes()).await;
            if let Err(error) = written {
                return Err(format!("Couldn't ask {program}: {error}"));
            }
        }
        _ => drop(input.take()),
    }
    let Some(stdout) = child.stdout.take() else {
        return Err(format!("Couldn't read {program}'s answer."));
    };

    let answer = tokio::time::timeout(ANSWER_LIMIT, async {
        let mut lines = BufReader::new(stdout).lines();
        let mut all = String::new();
        while let Ok(Some(line)) = lines.next_line().await {
            if let Some(found) = (probe.read)(&line) {
                return Some(found);
            }
            if all.len() < OUTPUT_CAP {
                all.push_str(&line);
                all.push('\n');
            }
        }
        (probe.read)(&all)
    })
    .await;
    drop(input);
    let _ = child.start_kill();
    let _ = tokio::time::timeout(Duration::from_secs(5), child.wait()).await;

    match answer {
        Ok(Some(found)) => Ok(found),
        Ok(None) => Err(format!("{program} didn't say which models it offers.")),
        Err(_) => Err(format!("{program} didn't answer in time.")),
    }
}

fn now() -> u32 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .ok()
        .and_then(|elapsed| u32::try_from(elapsed.as_secs()).ok())
        .unwrap_or_default()
}

pub mod saved;

#[cfg(test)]
mod tests;
