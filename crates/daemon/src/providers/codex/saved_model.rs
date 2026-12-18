//! The model Codex starts with for an account: the top-level `model` in `config.toml` in its home
//! (`~/.codex` when `CODEX_HOME` is unset).

use std::path::{Path, PathBuf};

use toml_edit::{DocumentMut, value};

use crate::providers::SavedModel;

pub(super) struct CodexSavedModel;

const FILE: &str = "config.toml";
const KEY: &str = "model";

impl SavedModel for CodexSavedModel {
    fn file(&self, config_dir: &Path) -> PathBuf {
        config_dir.join(FILE)
    }

    fn read(&self, text: &str) -> anyhow::Result<Option<String>> {
        let doc: DocumentMut = text.parse()?;
        Ok(doc
            .get(KEY)
            .and_then(|item| item.as_str())
            .map(str::trim)
            .filter(|model| !model.is_empty())
            .map(str::to_string))
    }

    fn write(&self, text: &str, model: Option<&str>) -> anyhow::Result<String> {
        let mut doc: DocumentMut = text.parse()?;
        match model {
            Some(model) => doc[KEY] = value(model),
            None => {
                doc.remove(KEY);
            }
        }
        Ok(doc.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_model_stays_above_the_tables_and_the_rest_is_kept() {
        let text = "# mine\napproval_policy = \"never\"\n\n[mcp_servers.linear]\nurl = \"https://mcp.linear.app/mcp\"\n";
        let saved = CodexSavedModel;
        assert_eq!(saved.read(text).unwrap(), None);

        let changed = saved.write(text, Some("gpt-5.6-terra")).unwrap();
        assert_eq!(
            saved.read(&changed).unwrap().as_deref(),
            Some("gpt-5.6-terra")
        );
        let model_at = changed.find("model =").unwrap();
        assert!(model_at < changed.find("[mcp_servers.linear]").unwrap());
        assert!(changed.starts_with("# mine\n"));

        let cleared = saved.write(&changed, None).unwrap();
        assert_eq!(cleared, text);
    }
}
