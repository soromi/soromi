//! The ports something on this computer is listening on, which a Browser tab can open: a dev server
//! started in a session shows up here without its address being typed.

use std::process::{Command, Stdio};

use soromi_protocol::LocalPort;

/// From here up the system hands ports out by itself, for connections and helpers rather than for
/// anything a person would open.
const EPHEMERAL_FROM: u16 = 49152;

/// Programs of the system that listen on a low port, and serve nothing to look at.
const NOT_FOR_LOOKING_AT: [&str; 4] = ["ControlCe", "rapportd", "sharingd", "cupsd"];

/// The ports listening now, lowest first.
pub fn listening() -> Vec<LocalPort> {
    // Every viewport with a Browser tab's start page open asks every few seconds: what one was
    // just told does for the next.
    static LAST: std::sync::Mutex<Option<(std::time::Instant, Vec<LocalPort>)>> =
        std::sync::Mutex::new(None);
    let mut last = LAST.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    if let Some((at, ports)) = last.as_ref()
        && at.elapsed() < FRESH_FOR
    {
        return ports.clone();
    }
    let own = std::process::id();
    let ports = lsof_output()
        .map(|listing| parse_lsof(&listing, own))
        .unwrap_or_default();
    *last = Some((std::time::Instant::now(), ports.clone()));
    ports
}

/// How long a list of ports is given out again before the system is asked anew.
const FRESH_FOR: std::time::Duration = std::time::Duration::from_secs(2);

fn lsof_output() -> Option<String> {
    let output = Command::new("lsof")
        .args(["-nP", "-iTCP", "-sTCP:LISTEN", "-Fpcn"])
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .output()
        .ok()?;
    String::from_utf8(output.stdout).ok()
}

/// Reads `lsof -F`: a `p<pid>` line, a `c<program>` line, then an `n<address>:<port>` line for each
/// socket it listens on. This daemon's own ports (`own`) are left out.
fn parse_lsof(listing: &str, own: u32) -> Vec<LocalPort> {
    let mut ports: Vec<LocalPort> = Vec::new();
    let mut pid = 0;
    let mut process = None;
    for line in listing.lines() {
        let Some((field, value)) = line.split_at_checked(1) else {
            continue;
        };
        match field {
            "p" => {
                pid = value.parse().unwrap_or(0);
                process = None;
            }
            "c" => process = Some(value.to_string()),
            "n" if pid != own => {
                let Some(port) = value.rsplit(':').next().and_then(|p| p.parse::<u16>().ok())
                else {
                    continue;
                };
                let hidden = process
                    .as_deref()
                    .is_some_and(|name| NOT_FOR_LOOKING_AT.contains(&name));
                if port < EPHEMERAL_FROM && !hidden && !ports.iter().any(|known| known.port == port)
                {
                    ports.push(LocalPort {
                        port,
                        process: process.clone(),
                    });
                }
            }
            _ => {}
        }
    }
    ports.sort_by_key(|port| port.port);
    ports
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_listing_gives_each_port_once_lowest_first() {
        let listing = "p100\ncnode\nn*:5173\nn[::1]:5173\np200\ncpython3\nn127.0.0.1:3000\n";
        let ports = parse_lsof(listing, 1);
        assert_eq!(
            ports,
            vec![
                LocalPort {
                    port: 3000,
                    process: Some("python3".into())
                },
                LocalPort {
                    port: 5173,
                    process: Some("node".into())
                },
            ]
        );
    }

    #[test]
    fn its_own_the_systems_and_passing_ports_are_left_out() {
        let listing =
            "p1\ncsoromi-da\nn*:8318\np2\ncControlCe\nn*:5000\np3\ncnode\nn*:60123\nn*:8080\n";
        let ports = parse_lsof(listing, 1);
        assert_eq!(
            ports,
            vec![LocalPort {
                port: 8080,
                process: Some("node".into())
            }]
        );
    }
}
