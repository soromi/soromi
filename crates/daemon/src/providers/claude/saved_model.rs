//! The model Claude Code starts with for an account: `model` in `settings.json` in its config dir
//! (`~/.claude` when `CLAUDE_CONFIG_DIR` is unset). Claude writes it itself when `/model` is used
//! in a session ("saved as your default for new sessions").

use std::path::{Path, PathBuf};

use serde_json::Value;

use crate::integrations::json::Members;
use crate::providers::SavedModel;

pub(super) struct ClaudeSavedModel;

const FILE: &str = "settings.json";
const KEY: &str = "model";

impl SavedModel for ClaudeSavedModel {
    fn file(&self, config_dir: &Path) -> PathBuf {
        config_dir.join(FILE)
    }

    fn locks(&self) -> bool {
        true
    }

    fn read(&self, text: &str) -> anyhow::Result<Option<String>> {
        let members = Members::parse(text)?;
        let Some(raw) = members.get(KEY) else {
            return Ok(None);
        };
        Ok(match serde_json::from_str::<Value>(raw)? {
            Value::String(model) if !model.trim().is_empty() => Some(model),
            _ => None,
        })
    }

    fn write(&self, text: &str, model: Option<&str>) -> anyhow::Result<String> {
        let mut members = Members::parse(text)?;
        match model {
            Some(model) => members.set(KEY, Value::String(model.to_string()).to_string()),
            None => {
                members.remove(KEY);
            }
        }
        Ok(format!("{}\n", members.text(0)))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_model_is_read_and_changed_with_the_rest_kept() {
        let text = "{\n  \"permissions\": {\n    \"allow\": []\n  },\n  \"model\": \"claude-opus-4-8[1m]\",\n  \"theme\": \"dark\"\n}\n";
        let saved = ClaudeSavedModel;
        assert_eq!(
            saved.read(text).unwrap().as_deref(),
            Some("claude-opus-4-8[1m]")
        );

        let changed = saved.write(text, Some("fable")).unwrap();
        assert_eq!(
            changed,
            "{\n  \"permissions\": {\n    \"allow\": []\n  },\n  \"model\": \"fable\",\n  \"theme\": \"dark\"\n}\n"
        );

        let cleared = saved.write(text, None).unwrap();
        assert_eq!(saved.read(&cleared).unwrap(), None);
        assert!(cleared.contains("\"theme\": \"dark\""));
    }

    #[test]
    fn a_missing_file_names_no_model_and_gets_one() {
        let saved = ClaudeSavedModel;
        assert_eq!(saved.read("").unwrap(), None);
        assert_eq!(
            saved.write("", Some("sonnet")).unwrap(),
            "{\n  \"model\": \"sonnet\"\n}\n"
        );
    }
}
