//! Signing an account's agent in from Soromi, the agent's own way: its CLI's sign-in command
//! (`Provider::sign_in_args`), run in a terminal of its own with the account's config dir, read for
//! what the person has to do (`Provider::sign_in_prompt`), and handed the code they bring back.
//!
//! One per login at a time. Every viewport hears how each goes, so one started from a phone
//! carries on while its app is behind the browser (its link may drop meanwhile), and is picked up
//! again when it comes back; the computer sees it too.

use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use portable_pty::{ChildKiller, CommandBuilder, MasterPty, PtySize, native_pty_system};
use soromi_protocol::SignInStep;
use tokio::sync::broadcast;

use crate::providers::{self, Provider, sign_in::terminal_text};

/// How long a sign-in may wait on the person before it is given up.
const TIMEOUT: Duration = Duration::from_secs(15 * 60);
/// How much of what the command prints is kept to read: its prompt comes first, and its last line
/// is what a failure says.
const OUTPUT_CAP: usize = 64 * 1024;

/// One login: an agent, and the config dir its account keeps it in (as the account names it).
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct Login {
    pub provider: String,
    pub config_dir: String,
}

/// A step of one sign-in, as every viewport is told it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SignInUpdate {
    pub login: Login,
    pub step: SignInStep,
}

struct Running {
    /// Which run this is: a run that was cancelled or started over finds another in its place and
    /// says nothing more.
    generation: u64,
    step: SignInStep,
    writer: Box<dyn Write + Send>,
    killer: Box<dyn ChildKiller + Send + Sync>,
    /// Held for the run's life: dropping it hangs up on the command.
    _master: Box<dyn MasterPty + Send>,
}

pub struct SignIns {
    running: Mutex<HashMap<Login, Running>>,
    updates: broadcast::Sender<SignInUpdate>,
    next: AtomicU64,
    /// What runs in place of each provider's own command: a test's stand-in.
    program: Option<PathBuf>,
}

impl Default for SignIns {
    fn default() -> Self {
        Self {
            running: Mutex::new(HashMap::new()),
            updates: broadcast::channel(64).0,
            next: AtomicU64::new(1),
            program: None,
        }
    }
}

impl SignIns {
    pub fn subscribe(&self) -> broadcast::Receiver<SignInUpdate> {
        self.updates.subscribe()
    }

    /// The sign-ins still running, each at the step it is at.
    pub fn current(&self) -> Vec<SignInUpdate> {
        let running = self.running.lock().unwrap();
        running
            .iter()
            .map(|(login, run)| SignInUpdate {
                login: login.clone(),
                step: run.step.clone(),
            })
            .collect()
    }

    /// Starts signing `login` in, over one that was already running for it. `here`: the person is
    /// at this computer (see `Provider::sign_in_args`).
    pub fn start(self: &Arc<Self>, login: Login, here: bool) {
        if let Some(run) = self.running.lock().unwrap().remove(&login) {
            stop(run);
        }
        let generation = self.next.fetch_add(1, Ordering::Relaxed);
        self.publish(&login, SignInStep::Starting);
        if let Err(message) = self.spawn(&login, here, generation) {
            self.publish(&login, SignInStep::Failed { message });
        }
    }

    /// Types back the code a sign-in's page showed, if it is waiting for one.
    pub fn code(&self, login: &Login, code: &str) {
        let mut running = self.running.lock().unwrap();
        let Some(run) = running.get_mut(login) else {
            return;
        };
        if !matches!(run.step, SignInStep::Open { paste: true, .. }) {
            return;
        }
        let typed = format!("{}\r", code.trim());
        if run.writer.write_all(typed.as_bytes()).is_err() || run.writer.flush().is_err() {
            return;
        }
        run.step = SignInStep::Checking;
        drop(running);
        self.publish(login, SignInStep::Checking);
    }

    /// Stops a sign-in that has not finished.
    pub fn cancel(&self, login: &Login) {
        let Some(run) = self.running.lock().unwrap().remove(login) else {
            return;
        };
        stop(run);
        self.publish(login, SignInStep::Cancelled);
    }

    fn spawn(self: &Arc<Self>, login: &Login, here: bool, generation: u64) -> Result<(), String> {
        let provider = providers::provider(&login.provider)
            .ok_or_else(|| format!("Soromi does not know the agent \"{}\".", login.provider))?;
        let args = provider.sign_in_args(here).ok_or_else(|| {
            format!(
                "Soromi can't sign in to {} yet: sign in from a terminal, with {} set to the account's folder.",
                provider.key(),
                provider.config_env_var()
            )
        })?;
        let home = dirs::home_dir().unwrap_or_default();
        let super::provider::LoginDir {
            credentials: dir,
            bound,
        } = super::provider::login_dir(provider, &login.config_dir);
        // A new account's folder is made when it is first signed in to.
        if let Some(dir) = &bound {
            let _ = std::fs::create_dir_all(dir);
        }

        let failed = |error: anyhow::Error| format!("Couldn't start {}: {error}", provider.key());
        let pair = native_pty_system()
            .openpty(PtySize {
                // Wide, so nothing it prints is wrapped: a link is read whole.
                cols: 1000,
                rows: 40,
                pixel_width: 0,
                pixel_height: 0,
            })
            .map_err(failed)?;
        let mut command = match &self.program {
            Some(program) => CommandBuilder::new(program),
            None => CommandBuilder::new(provider.command()),
        };
        command.args(&args);
        command.cwd(&home);
        for (key, value) in crate::system::child_env() {
            command.env(key, value);
        }
        if let Some(dir) = &bound {
            command.env(provider.config_env_var(), dir);
        }
        command.env("TERM", "xterm-256color");
        if !here {
            // Nobody is at this computer to use a browser opened on it.
            command.env("BROWSER", "true");
        }
        let mut child = pair.slave.spawn_command(command).map_err(failed)?;
        drop(pair.slave);
        let mut reader = pair.master.try_clone_reader().map_err(failed)?;
        let writer = pair.master.take_writer().map_err(failed)?;

        self.running.lock().unwrap().insert(
            login.clone(),
            Running {
                generation,
                step: SignInStep::Starting,
                writer,
                killer: child.clone_killer(),
                _master: pair.master,
            },
        );

        // Reads what it prints until it ends, then says how it ended.
        let service = self.clone();
        let read_login = login.clone();
        std::thread::spawn(move || {
            let mut raw = Vec::new();
            let mut buffer = [0u8; 4096];
            loop {
                match reader.read(&mut buffer) {
                    Ok(0) | Err(_) => break,
                    Ok(read) => {
                        if raw.len() < OUTPUT_CAP {
                            raw.extend_from_slice(&buffer[..read]);
                        }
                        let output = terminal_text(&String::from_utf8_lossy(&raw));
                        if let Some(prompt) = provider.sign_in_prompt(&output, here) {
                            service.prompted(&read_login, generation, prompt);
                        }
                    }
                }
            }
            let succeeded = child.wait().is_ok_and(|status| status.success());
            let output = terminal_text(&String::from_utf8_lossy(&raw));
            service.ended(&read_login, generation, provider, &dir, succeeded, &output);
        });

        // Given up on, if the person never comes back to it.
        let service = self.clone();
        let late_login = login.clone();
        std::thread::spawn(move || {
            std::thread::sleep(TIMEOUT);
            let mut running = service.running.lock().unwrap();
            if running.get(&late_login).map(|run| run.generation) != Some(generation) {
                return;
            }
            if let Some(run) = running.remove(&late_login) {
                drop(running);
                stop(run);
                service.publish(
                    &late_login,
                    SignInStep::Failed {
                        message: "The sign-in waited too long and was stopped. Start it again."
                            .into(),
                    },
                );
            }
        });
        Ok(())
    }

    /// The command has said what to do: passed on once, or again if it changes.
    fn prompted(&self, login: &Login, generation: u64, prompt: providers::sign_in::SignInPrompt) {
        let step = SignInStep::Open {
            url: prompt.url,
            code: prompt.code,
            paste: prompt.paste,
            opened: prompt.opened,
        };
        let mut running = self.running.lock().unwrap();
        let Some(run) = running.get_mut(login) else {
            return;
        };
        // Once a code is being checked, the prompt still in the output says nothing new.
        if run.generation != generation || run.step == step || run.step == SignInStep::Checking {
            return;
        }
        run.step = step.clone();
        drop(running);
        self.publish(login, step);
    }

    fn ended(
        &self,
        login: &Login,
        generation: u64,
        provider: &dyn Provider,
        dir: &std::path::Path,
        succeeded: bool,
        output: &str,
    ) {
        {
            let mut running = self.running.lock().unwrap();
            if running.get(login).map(|run| run.generation) != Some(generation) {
                return;
            }
            running.remove(login);
        }
        // A folder signed in before keeps its credential file through a failed attempt: the
        // command's own success is what says this one worked.
        let step = if succeeded && provider.is_logged_in(dir) {
            SignInStep::Done
        } else {
            SignInStep::Failed {
                message: failure(succeeded, output),
            }
        };
        self.publish(login, step);
    }

    fn publish(&self, login: &Login, step: SignInStep) {
        let _ = self.updates.send(SignInUpdate {
            login: login.clone(),
            step,
        });
    }
}

fn stop(mut run: Running) {
    let _ = run.killer.kill();
}

/// What a sign-in that ended without signing in says of it: the last thing its command printed.
fn failure(succeeded: bool, output: &str) -> String {
    let last = output
        .lines()
        .map(str::trim)
        .rfind(|line| !line.is_empty() && !line.ends_with('>'));
    match last {
        Some(line) if !succeeded => line.to_string(),
        _ => "The sign-in ended before it finished. Start it again.".to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_failure_says_what_the_command_said_last() {
        assert_eq!(
            failure(
                false,
                "Opening browser\nPaste code here if prompted > \nInvalid code\n"
            ),
            "Invalid code"
        );
        // A prompt is not a reason.
        assert_eq!(
            failure(false, "Paste code here if prompted > "),
            "The sign-in ended before it finished. Start it again."
        );
        // Ended well, yet not signed in: nothing it said explains that.
        assert_eq!(
            failure(true, "Login successful."),
            "The sign-in ended before it finished. Start it again."
        );
    }

    /// A stand-in for Claude's sign-in: prints its prompt, takes a code, and signs the folder in
    /// for the right one.
    const FAKE_CLAUDE: &str = r#"#!/bin/sh
printf 'Opening browser to sign in\nIf the browser did not open, visit: https://claude.com/cai/oauth/authorize?state=s\nPaste code here if prompted > '
read code
if [ "$code" = "good-code" ]; then
  printf '{"oauthAccount":{"emailAddress":"a@b.co"}}' > "$CLAUDE_CONFIG_DIR/.claude.json"
  echo "Login successful."
  exit 0
fi
echo "Invalid code"
exit 1
"#;

    fn fake_sign_ins(dir: &std::path::Path) -> Arc<SignIns> {
        use std::os::unix::fs::PermissionsExt;
        let program = dir.join("claude");
        std::fs::write(&program, FAKE_CLAUDE).unwrap();
        std::fs::set_permissions(&program, std::fs::Permissions::from_mode(0o755)).unwrap();
        Arc::new(SignIns {
            program: Some(program),
            ..SignIns::default()
        })
    }

    /// The next step, waiting for it up to five seconds.
    fn next_step(updates: &mut broadcast::Receiver<SignInUpdate>) -> SignInStep {
        for _ in 0..100 {
            if let Ok(update) = updates.try_recv() {
                return update.step;
            }
            std::thread::sleep(Duration::from_millis(50));
        }
        panic!("no step came");
    }

    #[test]
    fn a_code_brought_back_signs_the_account_in() {
        let bin = tempfile::tempdir().unwrap();
        let account = tempfile::tempdir().unwrap();
        let sign_ins = fake_sign_ins(bin.path());
        let mut updates = sign_ins.subscribe();
        let login = Login {
            provider: "claude".into(),
            config_dir: account.path().to_string_lossy().into_owned(),
        };

        sign_ins.start(login.clone(), false);
        assert_eq!(next_step(&mut updates), SignInStep::Starting);
        let open = SignInStep::Open {
            url: "https://claude.com/cai/oauth/authorize?state=s".into(),
            code: None,
            paste: true,
            opened: false,
        };
        assert_eq!(next_step(&mut updates), open);
        // A viewport that comes in now is told where it is.
        assert_eq!(sign_ins.current()[0].step, open);

        sign_ins.code(&login, "  good-code \n");
        assert_eq!(next_step(&mut updates), SignInStep::Checking);
        assert_eq!(next_step(&mut updates), SignInStep::Done);
        assert!(crate::accounts::provider::is_logged_in(
            "claude",
            &login.config_dir
        ));
        assert!(sign_ins.current().is_empty());
    }

    #[test]
    fn a_wrong_code_says_why_it_failed() {
        let bin = tempfile::tempdir().unwrap();
        let account = tempfile::tempdir().unwrap();
        let sign_ins = fake_sign_ins(bin.path());
        let mut updates = sign_ins.subscribe();
        let login = Login {
            provider: "claude".into(),
            config_dir: account.path().to_string_lossy().into_owned(),
        };

        sign_ins.start(login.clone(), false);
        next_step(&mut updates);
        next_step(&mut updates);
        sign_ins.code(&login, "bad-code");
        assert_eq!(next_step(&mut updates), SignInStep::Checking);
        assert_eq!(
            next_step(&mut updates),
            SignInStep::Failed {
                message: "Invalid code".into()
            }
        );
    }

    #[test]
    fn a_cancelled_sign_in_stops_and_says_so() {
        let bin = tempfile::tempdir().unwrap();
        let account = tempfile::tempdir().unwrap();
        let sign_ins = fake_sign_ins(bin.path());
        let mut updates = sign_ins.subscribe();
        let login = Login {
            provider: "claude".into(),
            config_dir: account.path().to_string_lossy().into_owned(),
        };

        sign_ins.start(login.clone(), false);
        next_step(&mut updates);
        next_step(&mut updates);
        sign_ins.cancel(&login);

        assert_eq!(next_step(&mut updates), SignInStep::Cancelled);
        // Its end is not reported as a failure after it.
        std::thread::sleep(Duration::from_millis(300));
        assert!(updates.try_recv().is_err());
        assert!(sign_ins.current().is_empty());
    }

    #[test]
    fn an_agent_soromi_cannot_sign_in_says_so() {
        let sign_ins = Arc::new(SignIns::default());
        let mut updates = sign_ins.subscribe();
        let login = Login {
            provider: "nope".into(),
            config_dir: "/tmp/nowhere".into(),
        };

        sign_ins.start(login.clone(), true);

        assert_eq!(updates.try_recv().unwrap().step, SignInStep::Starting);
        let ended = updates.try_recv().unwrap();
        assert_eq!(ended.login, login);
        assert!(matches!(ended.step, SignInStep::Failed { .. }));
        assert!(sign_ins.current().is_empty());
    }
}
