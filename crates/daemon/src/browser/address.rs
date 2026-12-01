//! Completing what is typed into a Browser tab into an address it can open: `3000` is
//! `http://localhost:3000`, a machine on the network is plain `http`, anything else `https`.

/// The address to open for what was typed, or why it cannot be opened. Only the web: the page runs
/// on this computer, and a `file:` or `chrome:` address would reach past what a tab is for.
pub fn complete(typed: &str) -> Result<String, String> {
    let typed = typed.trim();
    if typed.is_empty() || typed == "about:blank" {
        return Ok("about:blank".to_string());
    }
    if typed.chars().any(char::is_whitespace) {
        return Err(format!("\"{typed}\" is not a web address."));
    }
    if let Some((scheme, _)) = typed.split_once("://") {
        return match scheme.to_ascii_lowercase().as_str() {
            "http" | "https" => Ok(typed.to_string()),
            _ => Err(format!(
                "Only web addresses can be opened, not {scheme}://."
            )),
        };
    }
    // `about:`, `file:`, `javascript:` and the like, which a host with a port (`localhost:3000`)
    // is told from by what follows its colon.
    if let Some((scheme, rest)) = typed.split_once(':')
        && !typed.starts_with('[')
        && !rest.chars().next().is_some_and(|c| c.is_ascii_digit())
    {
        return Err(format!("Only web addresses can be opened, not {scheme}:."));
    }
    if typed.chars().all(|c| c.is_ascii_digit()) {
        return Ok(format!("http://localhost:{typed}"));
    }
    if let Some(port) = typed.strip_prefix(':') {
        return Ok(format!("http://localhost:{port}"));
    }
    let scheme = if is_nearby(host_of(typed)) {
        "http"
    } else {
        "https"
    };
    Ok(format!("{scheme}://{typed}"))
}

/// The host of an address without its scheme.
fn host_of(address: &str) -> &str {
    let end = address.find(['/', '?', '#']).unwrap_or(address.len());
    let host = &address[..end];
    if host.starts_with('[') {
        // An IPv6 address keeps its colons.
        return host.split(']').next().map_or(host, |inner| &inner[1..]);
    }
    host.split(':').next().unwrap_or(host)
}

/// Whether a host is this computer or one near it, where a server rarely has a certificate: a name
/// with no dot in it (`myserver`), or a private address.
fn is_nearby(host: &str) -> bool {
    let host = host.to_ascii_lowercase();
    if !host.contains('.') || host.ends_with(".localhost") || host.ends_with(".local") {
        return true;
    }
    match host.parse::<std::net::IpAddr>() {
        Ok(std::net::IpAddr::V4(ip)) => ip.is_loopback() || ip.is_private() || ip.is_unspecified(),
        Ok(std::net::IpAddr::V6(ip)) => ip.is_loopback(),
        Err(_) => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_port_is_on_this_computer() {
        assert_eq!(complete("3000").unwrap(), "http://localhost:3000");
        assert_eq!(complete(":5173").unwrap(), "http://localhost:5173");
        assert_eq!(
            complete(" localhost:3000/app ").unwrap(),
            "http://localhost:3000/app"
        );
    }

    #[test]
    fn a_machine_nearby_is_plain_http_and_anything_else_https() {
        assert_eq!(
            complete("192.168.1.8:8080").unwrap(),
            "http://192.168.1.8:8080"
        );
        assert_eq!(complete("127.0.0.1").unwrap(), "http://127.0.0.1");
        assert_eq!(
            complete("app.localhost:3000").unwrap(),
            "http://app.localhost:3000"
        );
        assert_eq!(complete("nas.local").unwrap(), "http://nas.local");
        assert_eq!(
            complete("myserver:9000/x").unwrap(),
            "http://myserver:9000/x"
        );
        assert_eq!(complete("[::1]:3000").unwrap(), "http://[::1]:3000");
        assert_eq!(complete("example.com").unwrap(), "https://example.com");
        assert_eq!(
            complete("example.com:8443/a?b=1").unwrap(),
            "https://example.com:8443/a?b=1"
        );
    }

    #[test]
    fn a_full_address_stays_as_typed() {
        assert_eq!(
            complete("http://example.com").unwrap(),
            "http://example.com"
        );
        assert_eq!(complete("https://a.test/b").unwrap(), "https://a.test/b");
        assert_eq!(complete("").unwrap(), "about:blank");
    }

    #[test]
    fn only_the_web_can_be_opened() {
        assert!(complete("file:///etc/passwd").is_err());
        assert!(complete("chrome://settings").is_err());
        assert!(complete("javascript:alert(1)").is_err());
        assert!(complete("about:config").is_err());
        assert!(complete("two words").is_err());
    }
}
