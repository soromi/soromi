//! Which models the installed Claude Code offers. It lists them in its answer to the `initialize`
//! request that opens a headless session, before anything is asked of a model, so asking costs
//! nothing: the session is closed once it has answered.

use serde_json::Value;

use crate::providers::{FoundModel, FoundModels, ModelsProbe};

pub const PROBE: ModelsProbe = ModelsProbe {
    args: &[
        "-p",
        "--input-format",
        "stream-json",
        "--output-format",
        "stream-json",
        "--verbose",
    ],
    input: Some(
        r#"{"type":"control_request","request_id":"models","request":{"subtype":"initialize","hooks":{}}}"#,
    ),
    read,
};

const MILLION: u32 = 1_000_000;

fn read(line: &str) -> Option<FoundModels> {
    let frame: Value = serde_json::from_str(line.trim()).ok()?;
    if frame["type"] != "control_response" {
        return None;
    }
    let answer = &frame["response"]["response"];
    let models = answer["models"].as_array()?;
    let listed_by = match answer["claude_code_version"].as_str() {
        Some(version) => format!("Claude Code {version}"),
        None => "Claude Code".to_string(),
    };
    Some(FoundModels {
        listed_by,
        models: models.iter().filter_map(model).collect(),
    })
}

fn model(entry: &Value) -> Option<FoundModel> {
    let value = entry["value"].as_str()?.trim();
    // The CLI's own default is what Soromi's "Default" already stands for.
    if value.is_empty() || value == "default" {
        return None;
    }
    let efforts = if entry["supportsEffort"].as_bool() == Some(true) {
        entry["supportedEffortLevels"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(Value::as_str)
            .map(String::from)
            .collect()
    } else {
        Vec::new()
    };
    Some(FoundModel {
        value: value.to_string(),
        label: entry["displayName"].as_str().unwrap_or(value).to_string(),
        description: entry["description"]
            .as_str()
            .unwrap_or_default()
            .to_string(),
        efforts,
        // A model asked for with a 1M window says so in its name.
        context_limit: value.ends_with("[1m]").then_some(MILLION),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn its_answer_to_initialize_lists_the_models_it_offers() {
        let answer = r#"{"type":"control_response","response":{"subtype":"success","request_id":"models","response":{"commands":[],"claude_code_version":"2.1.310","models":[
            {"value":"default","resolvedModel":"claude-opus-5-5","displayName":"Default (recommended)","description":"Use the default model","supportsEffort":true,"supportedEffortLevels":["low","high"]},
            {"value":"claude-fable-5-1[1m]","resolvedModel":"claude-fable-5-1","displayName":"Fable","description":"Fable 5.1 · Most capable","supportsEffort":true,"supportedEffortLevels":["low","medium","high","xhigh","max"]},
            {"value":"haiku","resolvedModel":"claude-haiku-5-5","displayName":"Haiku","description":"Haiku 5.5 · Fastest","supportsEffort":false}
        ]}}}"#;

        let found = read(&answer.replace('\n', "")).unwrap();

        assert_eq!(found.listed_by, "Claude Code 2.1.310");
        let values: Vec<&str> = found.models.iter().map(|m| m.value.as_str()).collect();
        assert_eq!(values, ["claude-fable-5-1[1m]", "haiku"]);
        assert_eq!(found.models[0].label, "Fable");
        assert_eq!(found.models[0].context_limit, Some(MILLION));
        assert_eq!(found.models[0].efforts.len(), 5);
        assert_eq!(found.models[1].description, "Haiku 5.5 · Fastest");
        assert_eq!(found.models[1].context_limit, None);
        assert!(found.models[1].efforts.is_empty());
    }

    #[test]
    fn anything_else_it_prints_is_not_the_answer() {
        assert_eq!(read(r#"{"type":"system","subtype":"init"}"#), None);
        assert_eq!(read("not json"), None);
    }
}
