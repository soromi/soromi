//! An MCP server's request for input (an elicitation), as Claude's CLI hands it to us over the
//! control channel (`control_request` / `elicitation`): which server asks, what it asks, and the
//! form it wants filled in (a flat JSON schema of plain values) or a page to open. Turned into an
//! approval with a form, so it is answered where a tool's request is.

use serde_json::Value;
use soromi_protocol::{ApprovalForm, FormChoice, FormField, FormFieldKind, ToolApproval, ToolKind};

/// The approval to show for one elicitation request (the `request` object of its frame).
pub fn approval(request_id: &str, request: &Value) -> ToolApproval {
    let text = |key: &str| request.get(key).and_then(Value::as_str).map(str::to_string);
    let server = text("mcp_server_name").unwrap_or_else(|| "MCP server".to_string());
    let message = text("message").unwrap_or_default();
    let url = text("url").filter(|_| text("mode").as_deref() == Some("url"));
    let fields = match &url {
        Some(_) => Vec::new(),
        None => fields(request),
    };
    ToolApproval {
        id: request_id.to_string(),
        name: text("display_name").unwrap_or_else(|| server.clone()),
        path: None,
        body: Some(message.clone()).filter(|message| !message.is_empty()),
        kind: ToolKind::Other,
        form: Some(ApprovalForm {
            server,
            message,
            url,
            fields,
        }),
    }
}

/// The fields of its form, in the order the server gave them.
fn fields(request: &Value) -> Vec<FormField> {
    let Some(schema) = request.get("requested_schema") else {
        return Vec::new();
    };
    let Some(properties) = schema.get("properties").and_then(Value::as_object) else {
        return Vec::new();
    };
    let required: Vec<&str> = schema
        .get("required")
        .and_then(Value::as_array)
        .map(|names| names.iter().filter_map(Value::as_str).collect())
        .unwrap_or_default();
    // A JSON object keeps no order: the CLI says it beside the schema.
    let order: Vec<String> = request
        .get("property_order")
        .and_then(Value::as_array)
        .map(|names| {
            names
                .iter()
                .filter_map(Value::as_str)
                .map(str::to_string)
                .collect()
        })
        .unwrap_or_else(|| properties.keys().cloned().collect());

    order
        .iter()
        .filter_map(|name| {
            let property = properties.get(name)?;
            Some(field(name, property, required.contains(&name.as_str())))
        })
        .collect()
}

fn field(name: &str, property: &Value, required: bool) -> FormField {
    let text = |key: &str| {
        property
            .get(key)
            .and_then(Value::as_str)
            .map(str::to_string)
    };
    let choices = choices(property);
    let kind = if !choices.is_empty() {
        FormFieldKind::Choice
    } else {
        match property.get("type").and_then(Value::as_str) {
            Some("boolean") => FormFieldKind::Boolean,
            Some("number") => FormFieldKind::Number,
            Some("integer") => FormFieldKind::Integer,
            _ => FormFieldKind::Text,
        }
    };
    FormField {
        name: name.to_string(),
        title: text("title"),
        description: text("description"),
        kind,
        required,
        default: property.get("default").and_then(as_text),
        choices,
    }
}

/// A one-of string's options: `enum`, named by `enumNames` when given, or `oneOf` of `const`s.
fn choices(property: &Value) -> Vec<FormChoice> {
    if let Some(values) = property.get("enum").and_then(Value::as_array) {
        let names = property.get("enumNames").and_then(Value::as_array);
        return values
            .iter()
            .enumerate()
            .filter_map(|(index, value)| {
                let value = as_text(value)?;
                let label = names
                    .and_then(|names| names.get(index))
                    .and_then(Value::as_str)
                    .map(str::to_string)
                    .unwrap_or_else(|| value.clone());
                Some(FormChoice { value, label })
            })
            .collect();
    }
    property
        .get("oneOf")
        .and_then(Value::as_array)
        .map(|options| {
            options
                .iter()
                .filter_map(|option| {
                    let value = option.get("const").and_then(as_text)?;
                    let label = option
                        .get("title")
                        .and_then(Value::as_str)
                        .map(str::to_string)
                        .unwrap_or_else(|| value.clone());
                    Some(FormChoice { value, label })
                })
                .collect()
        })
        .unwrap_or_default()
}

fn as_text(value: &Value) -> Option<String> {
    match value {
        Value::String(text) => Some(text.clone()),
        Value::Bool(flag) => Some(flag.to_string()),
        Value::Number(number) => Some(number.to_string()),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_yes_or_no_question_is_one_box_to_check() {
        let request = json!({
            "subtype": "elicitation",
            "mcp_server_name": "tablepro",
            "message": "Allow a query on 'Bookr - Stg'?",
            "mode": "form",
            "requested_schema": {
                "type": "object",
                "properties": {
                    "approve": {
                        "type": "boolean",
                        "title": "Approve",
                        "description": "db.providers.updateOne({ uid: \"online.DEEMA.KW\" })"
                    }
                },
                "required": ["approve"]
            },
            "property_order": ["approve"]
        });

        let approval = approval("req-1", &request);
        assert_eq!(approval.id, "req-1");
        assert_eq!(approval.name, "tablepro");
        assert_eq!(
            approval.body.as_deref(),
            Some("Allow a query on 'Bookr - Stg'?")
        );
        let form = approval.form.expect("a form");
        assert_eq!(form.server, "tablepro");
        assert_eq!(form.url, None);
        assert_eq!(form.fields.len(), 1);
        let field = &form.fields[0];
        assert_eq!(field.name, "approve");
        assert_eq!(field.kind, FormFieldKind::Boolean);
        assert_eq!(field.title.as_deref(), Some("Approve"));
        assert!(field.required);
    }

    #[test]
    fn fields_keep_the_order_the_server_gave_and_their_kinds() {
        let request = json!({
            "mcp_server_name": "deploy",
            "message": "Where to?",
            "requested_schema": {
                "properties": {
                    "region": { "type": "string", "enum": ["eu", "us"], "enumNames": ["Europe", "US"] },
                    "count": { "type": "integer", "default": 2 },
                    "note": { "type": "string" },
                    "tier": { "type": "string", "oneOf": [{ "const": "gold", "title": "Gold" }] }
                }
            },
            "property_order": ["note", "region", "count", "tier"]
        });

        let form = approval("r", &request).form.unwrap();
        let names: Vec<_> = form.fields.iter().map(|f| f.name.as_str()).collect();
        assert_eq!(names, ["note", "region", "count", "tier"]);
        assert_eq!(form.fields[0].kind, FormFieldKind::Text);
        assert!(!form.fields[0].required);
        assert_eq!(form.fields[1].kind, FormFieldKind::Choice);
        assert_eq!(form.fields[1].choices[1].label, "US");
        assert_eq!(form.fields[2].kind, FormFieldKind::Integer);
        assert_eq!(form.fields[2].default.as_deref(), Some("2"));
        assert_eq!(form.fields[3].choices[0].value, "gold");
    }

    #[test]
    fn a_page_to_open_has_no_fields() {
        let request = json!({
            "mcp_server_name": "github",
            "message": "Authorize access",
            "mode": "url",
            "url": "https://github.com/login/oauth/authorize?x=1",
            "elicitation_id": "e1"
        });

        let form = approval("r", &request).form.unwrap();
        assert_eq!(
            form.url.as_deref(),
            Some("https://github.com/login/oauth/authorize?x=1")
        );
        assert!(form.fields.is_empty());
    }
}
