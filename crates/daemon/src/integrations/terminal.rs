//! Running a command in a terminal of its own, followed as it prints.

/// Runs a command in a pseudo-terminal of its own under `env` and nothing else, feeding each line
/// it prints (its colours and cursor moves stripped) to `lines`. Gives the child to wait on, and
/// a way to kill it meanwhile.
pub fn spawn(
    program: &str,
    args: &[String],
    env: &[(String, String)],
    lines: tokio::sync::mpsc::UnboundedSender<String>,
) -> anyhow::Result<(
    Box<dyn portable_pty::Child + Send + Sync>,
    Box<dyn portable_pty::ChildKiller + Send + Sync>,
)> {
    use std::io::Read;

    let pty = portable_pty::native_pty_system();
    // Wide, so a long address stays on one line.
    let pair = pty.openpty(portable_pty::PtySize {
        rows: 40,
        cols: 500,
        pixel_width: 0,
        pixel_height: 0,
    })?;
    let mut cmd = portable_pty::CommandBuilder::new(program);
    for arg in args {
        cmd.arg(arg);
    }
    // Nowhere in particular, so no project's server of the same name is the one signed in to.
    cmd.cwd("/");
    cmd.env_clear();
    for (key, value) in env {
        cmd.env(key, value);
    }
    cmd.env("TERM", "xterm-256color");
    let child = pair.slave.spawn_command(cmd)?;
    // Drop the slave so the master reads EOF once the child exits.
    drop(pair.slave);
    let killer = child.clone_killer();
    let mut reader = pair.master.try_clone_reader()?;
    let master = pair.master;
    std::thread::spawn(move || {
        // The master stays open as long as the child is read, and closes with it.
        let _master = master;
        let mut buf = [0u8; 4096];
        let mut pending: Vec<u8> = Vec::new();
        let say = |bytes: &[u8]| {
            let text = plain(&String::from_utf8_lossy(bytes));
            if !text.trim().is_empty() {
                let _ = lines.send(text);
            }
        };
        loop {
            match reader.read(&mut buf) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    pending.extend_from_slice(&buf[..n]);
                    while let Some(at) = pending.iter().position(|b| *b == b'\n' || *b == b'\r') {
                        let line: Vec<u8> = pending.drain(..=at).collect();
                        say(&line[..line.len() - 1]);
                    }
                }
            }
        }
        say(&pending);
    });
    Ok((child, killer))
}

/// Terminal output as plain text: its escape sequences (colours, cursor moves, links) taken out.
fn plain(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        if c != '\x1b' {
            out.push(c);
            continue;
        }
        match chars.next() {
            // CSI: parameters and intermediates, then one final byte in @..~.
            Some('[') => {
                for c in chars.by_ref() {
                    if ('@'..='~').contains(&c) {
                        break;
                    }
                }
            }
            // OSC (titles, hyperlinks): up to BEL or ESC \.
            Some(']') => {
                let mut last = '\0';
                for c in chars.by_ref() {
                    if c == '\x07' || (last == '\x1b' && c == '\\') {
                        break;
                    }
                    last = c;
                }
            }
            // A two-byte sequence, or a stray escape.
            Some(_) | None => {}
        }
    }
    out
}

/// What a command said that explains why it failed: its last line of complaint, else its last
/// line that is not the address it printed.
pub fn failure_words(said: &[String]) -> Option<String> {
    let lines: Vec<&str> = said
        .iter()
        .map(|line| line.trim())
        .filter(|line| !line.is_empty() && first_url(line).is_none())
        .collect();
    let telling = lines.iter().rev().find(|line| {
        let lower = line.to_lowercase();
        [
            "couldn't",
            "could not",
            "error",
            "failed",
            "denied",
            "invalid",
        ]
        .iter()
        .any(|word| lower.contains(word))
    });
    telling.or(lines.last()).map(|line| line.to_string())
}

/// The first web address in a line of CLI output, if any.
pub fn first_url(line: &str) -> Option<String> {
    line.split_whitespace()
        .map(|word| {
            word.trim_matches(|c: char| !c.is_alphanumeric() && !"/=&?#%_-.:~+".contains(c))
        })
        .find(|word| word.starts_with("https://") || word.starts_with("http://"))
        .map(str::to_string)
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use super::*;

    #[test]
    fn the_first_web_address_in_a_line_is_found() {
        assert_eq!(
            first_url("Open this: https://mcp.linear.app/authorize?x=1&y=2 to continue."),
            Some("https://mcp.linear.app/authorize?x=1&y=2".to_string())
        );
        assert_eq!(first_url("Successfully logged in."), None);
        assert_eq!(
            first_url("(https://example.com/cb)"),
            Some("https://example.com/cb".to_string())
        );
    }

    #[test]
    fn terminal_output_is_read_plain_and_a_failure_is_explained() {
        assert_eq!(
            plain("\x1b[1mStarting\x1b[0m \x1b]8;;https://x\x07link\x1b]8;;\x1b\\ done\x1b[?25h"),
            "Starting link done"
        );
        assert_eq!(plain("no escapes"), "no escapes");
        let said: Vec<String> = [
            "Starting authentication for \"demo\"…",
            "Couldn't complete authentication for \"demo\": access denied.",
            "If the browser didn't open, visit:",
            "  https://mcp.linear.app/authorize?x=1",
            "",
            "Waiting for authorization… (^C to cancel)",
        ]
        .iter()
        .map(|s| s.to_string())
        .collect();
        assert_eq!(
            failure_words(&said).as_deref(),
            Some("Couldn't complete authentication for \"demo\": access denied.")
        );
        assert_eq!(failure_words(&["https://only.url".to_string()]), None);
        assert_eq!(failure_words(&["Bye".to_string()]).as_deref(), Some("Bye"));
    }

    /// Runs Claude's real `mcp login` in our terminal (its no-browser mode, so nothing opens):
    /// it must get past its "interactive terminal" check and print the page to open. Needs the
    /// `claude` command; run by hand with `--ignored --nocapture`.
    #[tokio::test]
    #[ignore]
    async fn claudes_login_runs_in_our_terminal() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(
            dir.path().join(".claude.json"),
            r#"{ "mcpServers": { "demo": { "type": "http", "url": "https://mcp.linear.app/mcp" } } }"#,
        )
        .unwrap();
        let mut env: Vec<(String, String)> = std::env::vars().collect();
        env.push((
            "CLAUDE_CONFIG_DIR".into(),
            dir.path().to_string_lossy().into_owned(),
        ));
        let provider = crate::providers::provider("claude").unwrap();
        let args: Vec<String> = ["mcp", "login", "demo", "--no-browser"]
            .iter()
            .map(|s| s.to_string())
            .collect();
        let (lines_tx, mut lines_rx) = tokio::sync::mpsc::unbounded_channel();
        let (_child, mut killer) = spawn(provider.command(), &args, &env, lines_tx).unwrap();
        let mut said = Vec::new();
        let deadline = tokio::time::Instant::now() + Duration::from_secs(20);
        loop {
            tokio::select! {
                line = lines_rx.recv() => match line {
                    Some(line) => {
                        println!("| {line}");
                        let url = first_url(&line);
                        said.push(line);
                        if url.is_some() { break; }
                    }
                    None => break,
                },
                _ = tokio::time::sleep_until(deadline) => break,
            }
        }
        let _ = killer.kill();
        let all = said.join("\n");
        assert!(!all.contains("isn't an interactive terminal"), "{all}");
        assert!(said.iter().any(|line| first_url(line).is_some()), "{all}");
    }
}
