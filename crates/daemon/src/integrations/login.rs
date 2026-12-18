//! Signing an agent in to one of its remote integrations: its CLI's own login, in a terminal of
//! its own, followed as it prints.

use std::time::Duration;

use super::terminal::{self, failure_words, first_url};
use super::{Target, check_name};

/// How long a sign-in may take: the person is in the browser meanwhile.
const LOGIN_LIMIT: Duration = Duration::from_secs(5 * 60);

/// Signs the agent in to a server by running its CLI's login under the account's environment, in
/// a terminal of its own (Claude's refuses anything less). The CLI opens the browser itself, on
/// this computer; a page it prints is handed to `on_url` as well (for a viewport elsewhere to
/// open). Resolves when the CLI is done, well or not.
pub async fn login(target: &Target, name: &str, on_url: impl Fn(String)) -> Result<(), String> {
    check_name(name)?;
    let args = target.config.login_args(name);
    let (lines_tx, mut lines_rx) = tokio::sync::mpsc::unbounded_channel::<String>();
    let (child, mut killer) = terminal::spawn(&target.command, &args, &target.env, lines_tx)
        .map_err(|error| format!("Couldn't run {}: {error:#}", target.command))?;
    let mut waited = tokio::task::spawn_blocking(move || {
        let mut child = child;
        child.wait()
    });

    let mut said = Vec::new();
    let mut told = false;
    let mut note = |line: String| {
        if !told && let Some(url) = first_url(&line) {
            told = true;
            on_url(url);
        }
        said.push(line);
    };
    let deadline = tokio::time::Instant::now() + LOGIN_LIMIT;
    let done = loop {
        tokio::select! {
            line = lines_rx.recv() => match line {
                Some(line) => note(line),
                // Its terminal closed: the CLI is done, or as good as.
                None => break (&mut waited).await,
            },
            done = &mut waited => break done,
            _ = tokio::time::sleep_until(deadline) => {
                let _ = killer.kill();
                return Err("The sign-in took too long; try it again.".to_string());
            }
        }
    };
    while let Ok(line) = lines_rx.try_recv() {
        note(line);
    }
    super::forget_health(&target.file);
    match done {
        Ok(Ok(status)) if status.success() => Ok(()),
        Ok(Ok(_)) => {
            Err(failure_words(&said).unwrap_or_else(|| "The sign-in didn't finish.".to_string()))
        }
        Ok(Err(error)) => Err(format!("Couldn't follow the sign-in: {error}")),
        Err(_) => Err("The sign-in didn't finish.".to_string()),
    }
}
