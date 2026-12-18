//! What of a server may be shown: its address and arguments with anything that looks like a secret
//! masked. Errs on masking; what is masked is still kept by an edit.

use std::sync::LazyLock;

use regex::Regex;
use soromi_protocol::ShownValue;

const DOTS: &str = "••••";

static SECRET_NAME: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)key|token|secret|passw|pwd|pass$|credential|auth|dsn|bearer|cookie|conn|header|signature|database.?ur[li]")
        .unwrap()
});
static TOKEN_PREFIX: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^(sk|pk|rk|whsec|ghp|gho|ghu|ghs|github_pat|glpat|xox[a-z]|lin_api|lin_oauth|sntry[a-z]*|ntn|secret|npg|sbp|figd|AKIA|eyJ)[-_A-Za-z0-9]{6,}")
        .unwrap()
});

/// An address: its sign-in part, query values, fragment and any token in its path masked.
pub fn url(address: &str) -> ShownValue {
    shown(address, mask_url(address))
}

/// A command's arguments, each masked as its own words and the flag before it call for.
pub fn args(args: &[String]) -> Vec<ShownValue> {
    // What the flag just seen says of the argument after it.
    enum Next {
        Plain,
        Secret,
        Pair,
    }
    let mut next = Next::Plain;
    args.iter()
        .map(|arg| {
            let was = std::mem::replace(&mut next, Next::Plain);
            let flag = arg.starts_with('-');
            if flag && !arg.contains('=') {
                let name = arg.trim_start_matches('-');
                if matches!(arg.as_str(), "-e" | "--env" | "-H" | "--header") {
                    next = Next::Pair;
                } else if matches!(arg.as_str(), "-p" | "-u" | "-k" | "-a")
                    || SECRET_NAME.is_match(name)
                {
                    next = Next::Secret;
                }
            }
            let masked = match was {
                Next::Secret if !arg.starts_with("--") => DOTS.to_string(),
                Next::Pair => match arg.find(['=', ':']) {
                    Some(at) => format!("{}{DOTS}", &arg[..=at]),
                    // Only named: its value comes from the environment.
                    None => arg.clone(),
                },
                _ => text(arg),
            };
            shown(arg, masked)
        })
        .collect()
}

/// One word or command.
pub fn word(text_: &str) -> ShownValue {
    shown(text_, text(text_))
}

/// What an agent said, its addresses and tokens masked.
pub fn words(said: &str) -> String {
    said.split(' ')
        .map(|word| {
            if word.contains("://") {
                mask_url(word)
            } else if looks_secret(word) {
                DOTS.to_string()
            } else {
                word.to_string()
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

fn shown(was: &str, masked: String) -> ShownValue {
    ShownValue {
        hidden: was != masked,
        value: masked,
    }
}

fn text(arg: &str) -> String {
    if is_reference(arg) {
        return arg.to_string();
    }
    if arg.chars().any(char::is_whitespace) || arg.contains(['{', ';', ',']) {
        // Several things in one (a shell line, JSON, a connection string): all or nothing.
        let telling = SECRET_NAME.is_match(arg)
            || arg.contains("://")
            || arg
                .split(|c: char| !(c.is_ascii_alphanumeric() || "-_.~+".contains(c)))
                .any(looks_secret);
        return if telling { DOTS.into() } else { arg.into() };
    }
    if let Some((name, value)) = arg.split_once('=')
        && !name.contains("://")
    {
        let name_tells = SECRET_NAME.is_match(name.trim_start_matches('-'));
        return if name_tells && !value.is_empty() && !is_reference(value) {
            format!("{name}={DOTS}")
        } else {
            format!("{name}={}", plain(value))
        };
    }
    if let Some((name, value)) = arg.split_once(':')
        && !arg.contains("://")
        && SECRET_NAME.is_match(name)
        && !value.is_empty()
    {
        return format!("{name}:{DOTS}");
    }
    plain(arg)
}

fn plain(value: &str) -> String {
    if value.contains("://") {
        mask_url(value)
    } else if looks_secret(value) {
        DOTS.to_string()
    } else {
        value.to_string()
    }
}

/// `${NAME}`: where a value comes from, rather than the value.
fn is_reference(value: &str) -> bool {
    value
        .strip_prefix("${")
        .and_then(|rest| rest.strip_suffix('}'))
        .is_some_and(|name| {
            !name.is_empty() && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
        })
}

fn mask_url(address: &str) -> String {
    let Some((scheme, rest)) = address.split_once("://") else {
        return address.to_string();
    };
    let (rest, fragment) = match rest.split_once('#') {
        Some((rest, _)) => (rest, format!("#{DOTS}")),
        None => (rest, String::new()),
    };
    let (rest, query) = match rest.split_once('?') {
        Some((rest, query)) => {
            let pairs: Vec<String> = query
                .split('&')
                .map(|pair| match pair.split_once('=') {
                    Some((name, value)) if value.is_empty() || is_reference(value) => {
                        format!("{name}={value}")
                    }
                    Some((name, _)) => format!("{name}={DOTS}"),
                    None if pair.is_empty() => String::new(),
                    None => DOTS.to_string(),
                })
                .collect();
            (rest, format!("?{}", pairs.join("&")))
        }
        None => (rest, String::new()),
    };
    // The last `@` ends the sign-in part, even past a `/` in a password left unescaped.
    let rest = match rest.rsplit_once('@') {
        Some((_, host)) => format!("{DOTS}@{host}"),
        None => rest.to_string(),
    };
    let path: Vec<String> = rest
        .split('/')
        .enumerate()
        .map(|(at, part)| {
            if at > 0 && looks_secret(part) {
                DOTS.to_string()
            } else {
                part.to_string()
            }
        })
        .collect();
    format!("{scheme}://{}{query}{fragment}", path.join("/"))
}

/// Whether a word is more like a token than something a person would write: a known prefix, or
/// long with letters and digits mixed within one of its parts.
fn looks_secret(word: &str) -> bool {
    if TOKEN_PREFIX.is_match(word) {
        return true;
    }
    word.len() >= 20
        && word
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || "-_.~+=".contains(c))
        && word.split(['-', '_', '.']).any(|part| {
            part.len() >= 4
                && part.chars().any(|c| c.is_ascii_digit())
                && part.chars().any(|c| c.is_ascii_alphabetic())
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn list(args_: &[&str]) -> Vec<String> {
        let args_: Vec<String> = args_.iter().map(|arg| arg.to_string()).collect();
        args(&args_).into_iter().map(|arg| arg.value).collect()
    }

    #[test]
    fn addresses_show_where_not_how_to_get_in() {
        for (address, seen) in [
            ("https://mcp.linear.app/mcp", "https://mcp.linear.app/mcp"),
            ("https://u:p@h/mcp", "https://••••@h/mcp"),
            ("postgres://u:p/w@x@h:5432/db", "postgres://••••@h:5432/db"),
            ("https://h/mcp?key=abc&x=", "https://h/mcp?key=••••&x="),
            ("https://h/mcp?abc#frag", "https://h/mcp?••••#••••"),
            (
                "https://h/s/a1b2c3d4e5f6a7b8c9d0e1/mcp",
                "https://h/s/••••/mcp",
            ),
            ("https://h/mcp?k=${KEY}", "https://h/mcp?k=${KEY}"),
        ] {
            assert_eq!(url(address).value, seen);
            assert_eq!(url(address).hidden, address != seen);
        }
    }

    #[test]
    fn arguments_hide_their_secrets_and_nothing_else() {
        let plain = [
            "-y",
            "@modelcontextprotocol/server-filesystem",
            "/Users/me/work",
            "--stdio",
            "-c",
            "mcp-server-postgres-2025",
            "--port=8080",
            "@playwright/mcp@latest",
        ];
        assert_eq!(list(&plain), plain);
        assert_eq!(list(&["--dsn", "postgres://u:p@h/db"]), ["--dsn", "••••"]);
        assert_eq!(
            list(&["--api-key=abc", "API_TOKEN=x"]),
            ["--api-key=••••", "API_TOKEN=••••"]
        );
        assert_eq!(list(&["postgres://u:p@h/db"]), ["postgres://••••@h/db"]);
        assert_eq!(list(&["-e", "A=b", "-e", "A"]), ["-e", "A=••••", "-e", "A"]);
        assert_eq!(
            list(&["--header", "Authorization: Bearer x"]),
            ["--header", "Authorization:••••"]
        );
        assert_eq!(list(&["Authorization:x"]), ["Authorization:••••"]);
        assert_eq!(list(&["sk-abcdefghij", "ghp_0123456789"]), ["••••", "••••"]);
        assert_eq!(list(&["-c", "run --token abc"]), ["-c", "••••"]);
        assert_eq!(
            list(&["{\"apiKey\":\"x\"}", "Server=h;Pwd=x"]),
            ["••••", "••••"]
        );
        assert_eq!(list(&["--token", "${TOKEN}"])[0], "--token");
        assert_eq!(list(&["${TOKEN}"]), ["${TOKEN}"]);
    }

    #[test]
    fn an_apps_path_stays_whole() {
        // The viewport finds the app's icon by it.
        let path = "/Applications/TablePro.app/Contents/MacOS/tablepro-mcp";
        assert_eq!(word(path).value, path);
    }

    #[test]
    fn what_an_agent_said_loses_its_addresses_secrets() {
        assert_eq!(
            words("Failed https://u:p@h/x?k=v with sk-abcdefghij now"),
            "Failed https://••••@h/x?k=•••• with •••• now"
        );
    }
}
