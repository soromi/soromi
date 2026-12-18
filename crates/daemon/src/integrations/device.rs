//! What a paired device is told of an agent's integrations: which there are and how each stands.
//! Not what they are set up with, which is the computer's own app's to show: no command, argument,
//! header, variable or file, and of an address only the server's name.

use soromi_protocol::{Integration, ServerMessage, ShownValue};

/// A list as a device gets it. Any other message comes back as it is.
pub fn for_device(message: ServerMessage) -> ServerMessage {
    match message {
        ServerMessage::Integrations {
            agent,
            account,
            items,
            shared_with,
            error,
            ..
        } => ServerMessage::Integrations {
            agent,
            account,
            path: String::new(),
            items: items.into_iter().map(shown).collect(),
            shared_with,
            note: None,
            // The agent's words may quote its config.
            error: error.map(|_| "They can't be listed. See Settings on the computer.".to_string()),
        },
        other => other,
    }
}

fn shown(item: Integration) -> Integration {
    let origin = |value: &ShownValue| {
        origin(&value.value).map(|value| ShownValue {
            value,
            hidden: false,
        })
    };
    Integration {
        url: item.url.as_ref().and_then(origin),
        // What tells its brand: the published package it runs, or the server it bridges to.
        args: item
            .args
            .iter()
            .filter(|arg| !arg.hidden)
            .filter_map(|arg| {
                origin(arg).or_else(|| {
                    package(&arg.value).map(|value| ShownValue {
                        value,
                        hidden: false,
                    })
                })
            })
            .collect(),
        source: String::new(),
        command: None,
        headers: Vec::new(),
        env: Vec::new(),
        extras: Vec::new(),
        off_in: Vec::new(),
        revision: String::new(),
        error: None,
        id: item.id,
        name: item.name,
        scope: item.scope,
        project: item.project,
        transport: item.transport,
        enabled: item.enabled,
        status: item.status,
        tools: item.tools,
    }
}

/// `https://host` of an address, without its sign-in part, path or query.
fn origin(address: &str) -> Option<String> {
    let url = reqwest::Url::parse(address).ok()?;
    if !matches!(url.scheme(), "http" | "https") {
        return None;
    }
    Some(format!("{}://{}", url.scheme(), url.host_str()?))
}

/// A scoped package's name (`@scope/name`), without its version.
fn package(arg: &str) -> Option<String> {
    let (scope, rest) = arg.strip_prefix('@')?.split_once('/')?;
    let name = rest.split('@').next()?;
    let plain = |part: &str| {
        !part.is_empty()
            && part
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
    };
    (plain(scope) && plain(name)).then(|| format!("@{scope}/{name}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn value(value: &str, hidden: bool) -> ShownValue {
        ShownValue {
            value: value.to_string(),
            hidden,
        }
    }

    #[test]
    fn a_device_is_told_which_there_are_and_none_of_what_they_are_set_up_with() {
        let item = Integration {
            id: "account:notes".to_string(),
            name: "notes".to_string(),
            source: "/Users/sam/.claude.json".to_string(),
            enabled: true,
            url: Some(value(
                "https://sam:pw@mcp.example.com/path-secret?key=query-secret",
                false,
            )),
            command: Some("/opt/secret/bin/run".to_string()),
            args: vec![
                value("-y", false),
                value("@acme/notes-mcp@1.2.3", false),
                value("--dir=/Users/sam/secret", false),
                value("https://bridge.example.com/secret?token=secret", false),
                value("@masked/secret", true),
                value("@acme/secret path", false),
            ],
            headers: vec!["X-Secret".to_string()],
            env: vec!["SECRET".to_string()],
            extras: vec!["secret".to_string()],
            off_in: vec!["~/secret".to_string()],
            revision: "secret".to_string(),
            tools: Some(vec!["search".to_string()]),
            error: Some("secret".to_string()),
            ..Integration::default()
        };
        let message = for_device(ServerMessage::Integrations {
            agent: "claude".to_string(),
            account: "work".to_string(),
            path: "/Users/sam/.claude.json".to_string(),
            items: vec![item],
            shared_with: vec!["home".to_string()],
            note: Some("secret".to_string()),
            error: Some("secret".to_string()),
        });

        let sent = serde_json::to_string(&message).unwrap();
        for private in ["secret", "SECRET", "Secret", "sam", "pw@", "/opt"] {
            assert!(!sent.contains(private), "{private} in {sent}");
        }
        let ServerMessage::Integrations {
            items, shared_with, ..
        } = message
        else {
            panic!("another message");
        };
        assert_eq!(shared_with, ["home"]);
        assert_eq!(items[0].url, Some(value("https://mcp.example.com", false)));
        assert_eq!(
            items[0].args,
            [
                value("@acme/notes-mcp", false),
                value("https://bridge.example.com", false)
            ]
        );
        assert_eq!(items[0].tools, Some(vec!["search".to_string()]));
        assert!(items[0].enabled);
    }

    #[test]
    fn an_odd_address_is_left_out() {
        assert_eq!(origin("file:///etc/passwd"), None);
        assert_eq!(origin("••••"), None);
        assert_eq!(
            origin("http://localhost:3000/x"),
            Some("http://localhost".to_string())
        );
        assert_eq!(package("@only-scope"), None);
        assert_eq!(package("plain-package"), None);
    }
}
