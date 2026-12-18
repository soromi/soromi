//! The servers turned off for an agent whose file has no switch, kept whole in Soromi's own file
//! (its owner's alone to read: they carry their secrets) until turned back on.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use super::store;

/// By the agent's file they came out of, then by name: each entry's own text.
#[derive(Default, Serialize, Deserialize)]
struct Parked(BTreeMap<String, BTreeMap<String, String>>);

fn file() -> PathBuf {
    crate::home::soromi_home().join("integrations.json")
}

fn parse(text: &str) -> anyhow::Result<Parked> {
    if text.trim().is_empty() {
        return Ok(Parked::default());
    }
    Ok(serde_json::from_str(text)?)
}

pub fn of(agent_file: &Path) -> anyhow::Result<BTreeMap<String, String>> {
    let mut parked = parse(&store::text(&file())?)?;
    Ok(parked.0.remove(&key(agent_file)).unwrap_or_default())
}

pub fn put(agent_file: &Path, name: &str, raw: &str) -> anyhow::Result<()> {
    store::update(&file(), false, |text| {
        let mut parked = parse(text)?;
        parked
            .0
            .entry(key(agent_file))
            .or_default()
            .insert(name.to_string(), raw.to_string());
        Ok(Some(serde_json::to_string_pretty(&parked)?))
    })
}

pub fn drop(agent_file: &Path, name: &str) -> anyhow::Result<()> {
    store::update(&file(), false, |text| {
        let mut parked = parse(text)?;
        let key = key(agent_file);
        let Some(list) = parked.0.get_mut(&key) else {
            return Ok(None);
        };
        if list.remove(name).is_none() {
            return Ok(None);
        }
        if list.is_empty() {
            parked.0.remove(&key);
        }
        Ok(Some(serde_json::to_string_pretty(&parked)?))
    })
}

fn key(agent_file: &Path) -> String {
    agent_file.to_string_lossy().into_owned()
}
