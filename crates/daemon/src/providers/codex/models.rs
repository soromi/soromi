//! Which models the installed Codex offers: `codex debug models` fetches its catalog and prints
//! it, the ones it hides from its own picker marked so.

use serde_json::Value;

use crate::providers::{FoundModel, FoundModels, ModelsProbe};

pub const PROBE: ModelsProbe = ModelsProbe {
    args: &["debug", "models"],
    input: None,
    read,
};

fn read(output: &str) -> Option<FoundModels> {
    let catalog: Value = serde_json::from_str(output.trim()).ok()?;
    let mut listed: Vec<&Value> = catalog["models"]
        .as_array()?
        .iter()
        .filter(|model| model["visibility"] == "list")
        .collect();
    // The order Codex's own picker shows them in.
    listed.sort_by_key(|model| model["priority"].as_i64().unwrap_or(i64::MAX));
    Some(FoundModels {
        listed_by: "Codex".to_string(),
        models: listed.into_iter().filter_map(model).collect(),
    })
}

fn model(entry: &Value) -> Option<FoundModel> {
    let value = entry["slug"].as_str()?.trim();
    if value.is_empty() {
        return None;
    }
    Some(FoundModel {
        value: value.to_string(),
        label: entry["display_name"].as_str().unwrap_or(value).to_string(),
        description: entry["description"]
            .as_str()
            .unwrap_or_default()
            .to_string(),
        efforts: entry["supported_reasoning_levels"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|level| level["effort"].as_str())
            .map(String::from)
            .collect(),
        context_limit: entry["context_window"]
            .as_u64()
            .and_then(|window| u32::try_from(window).ok()),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn its_catalog_gives_the_models_its_picker_shows_in_their_order() {
        let output = r#"{
          "models": [
            {"slug":"gpt-6-astra","display_name":"GPT-6-Astra","description":"Frontier intelligence.","visibility":"list","priority":2,"context_window":272000,"supported_reasoning_levels":[{"effort":"low"},{"effort":"ultra"}]},
            {"slug":"codex-auto-review","display_name":"Codex Auto Review","description":"Reviews.","visibility":"hide","priority":43},
            {"slug":"gpt-6.1-sol","display_name":"GPT-6.1-Sol","description":"Latest workhorse.","visibility":"list","priority":1,"context_window":272000,"supported_reasoning_levels":[]}
          ]
        }"#;

        let found = read(output).unwrap();

        assert_eq!(found.listed_by, "Codex");
        let values: Vec<&str> = found.models.iter().map(|m| m.value.as_str()).collect();
        assert_eq!(values, ["gpt-6.1-sol", "gpt-6-astra"]);
        assert_eq!(found.models[1].efforts, ["low", "ultra"]);
        assert_eq!(found.models[1].context_limit, Some(272_000));
        assert_eq!(found.models[0].label, "GPT-6.1-Sol");
    }

    #[test]
    fn a_line_of_it_is_not_the_catalog() {
        assert_eq!(read("{"), None);
    }
}
