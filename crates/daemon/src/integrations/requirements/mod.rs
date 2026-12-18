//! What integrations need on the machine: whether it is there, putting it there, and signing it
//! in. How is in `recipes`; this finds, runs and follows.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, LazyLock, Mutex};
use std::time::Duration;

use soromi_protocol::{
    Requirement, RequirementAction, RequirementInstall, RequirementStep, ServerMessage,
};

use super::terminal;
use recipes::{Os, Recipe};

mod recipes;

/// How long an install may take (a package manager may build things), and a sign-in.
const INSTALL_LIMIT: Duration = Duration::from_secs(20 * 60);
const SIGN_IN_LIMIT: Duration = Duration::from_secs(10 * 60);
/// How long asking whether it is signed in may take.
const STATUS_LIMIT: Duration = Duration::from_secs(15);

/// The environment programs are looked for and run in: that of the agents' own sessions, so what
/// is found here is what they find.
pub type Env = Vec<(String, String)>;

/// What is going on with a requirement, by its id: how far it is, and how to stop it.
struct Run {
    step: RequirementStep,
    stop: Arc<tokio::sync::Notify>,
}

static RUNS: LazyLock<Mutex<HashMap<&'static str, Run>>> = LazyLock::new(Mutex::default);

/// How the requirements asked about stand, in the order asked; ones not known are left out.
pub async fn check(ids: &[String], env: &Env) -> Vec<Requirement> {
    let mut found = Vec::new();
    for recipe in ids.iter().filter_map(|id| recipes::recipe(id)) {
        found.push(stand(recipe, env).await);
    }
    found
}

async fn stand(recipe: &'static Recipe, env: &Env) -> Requirement {
    let here = Os::here();
    let applies = here.is_some_and(|os| recipe.on.contains(&os));
    let place = match applies {
        true => find(recipe, env).await,
        false => None,
    };
    let step = RUNS
        .lock()
        .unwrap()
        .get(recipe.id)
        .map(|run| run.step.clone());
    let signed_in = match (&place, &recipe.sign_in) {
        // While something goes on it is about to change, and asking may go over the network.
        (Some(place), Some(sign_in)) if step.is_none() => {
            let said = output(&place.path, sign_in.status_args, env).await;
            said.and_then(|said| (sign_in.signed_in)(&said))
        }
        _ => None,
    };
    Requirement {
        id: recipe.id.to_string(),
        name: recipe.name.to_string(),
        about: recipe.about.to_string(),
        program: recipe.program.to_string(),
        applies,
        command: place.as_ref().map(Place::command),
        path: place.as_ref().map(|place| super::display_path(&place.path)),
        installs: recipe
            .installs
            .iter()
            .filter(|install| here.is_some_and(|os| install.on.contains(&os)))
            .map(|install| RequirementInstall {
                id: install.id.to_string(),
                label: install.label.to_string(),
                command: install.command_line(),
                page: install.page().map(str::to_string),
                missing: install
                    .needs
                    .filter(|(program, _)| on_path(program, env).is_none())
                    .map(|(_, name)| name.to_string()),
            })
            .collect(),
        signs_in: recipe.sign_in.is_some(),
        signed_in,
        docs: recipe.docs.to_string(),
        step,
    }
}

/// Installs a requirement the way picked (one of its recipe's for this system), telling `say` how
/// it goes. It counts as done when the program is there after, whatever the installer ended with.
pub async fn install(id: &str, way: &str, env: &Env, say: impl Fn(ServerMessage)) {
    let action = RequirementAction::Install;
    let picked = recipes::recipe(id).and_then(|recipe| {
        let here = Os::here()?;
        let install = recipe
            .installs
            .iter()
            .find(|install| install.id == way && install.on.contains(&here))?;
        Some((recipe, install.run()?))
    });
    let Some((recipe, (program, args))) = picked else {
        return say(told(
            id,
            failed(action, "It can't be installed that way here."),
        ));
    };
    let mut env = env.clone();
    for (key, value) in recipe.env {
        env.push((key.to_string(), value.to_string()));
    }
    // A package manager that would ask takes its own answer instead: nobody can type one.
    env.push(("NONINTERACTIVE".to_string(), "1".to_string()));
    env.push(("HOMEBREW_NO_ENV_HINTS".to_string(), "1".to_string()));
    let ended = follow(recipe, action, &program, &args, &env, INSTALL_LIMIT, &say).await;
    let step = match ended {
        Ended::Busy => return,
        Ended::Stopped => RequirementStep::Cancelled,
        Ended::Late => failed(action, "It took too long, so it was stopped."),
        Ended::Unrun(why) => failed(action, &why),
        Ended::Done(_, _) if find(recipe, &env).await.is_some() => RequirementStep::Done { action },
        Ended::Done(true, _) => failed(
            action,
            &format!(
                "It finished, but {} isn't where Soromi looks for it.",
                recipe.program
            ),
        ),
        Ended::Done(false, said) => failed(
            action,
            &terminal::failure_words(&said).unwrap_or_else(|| "It didn't finish.".to_string()),
        ),
    };
    say(told(recipe.id, step));
}

/// Signs a requirement in with its own login command, telling `say` the page and code it prints.
pub async fn sign_in(id: &str, env: &Env, say: impl Fn(ServerMessage)) {
    let action = RequirementAction::SignIn;
    let found = recipes::recipe(id).and_then(|recipe| {
        let sign_in = recipe.sign_in.as_ref()?;
        Some((recipe, sign_in, locate(recipe, env)?))
    });
    let Some((recipe, sign_in, place)) = found else {
        return say(told(id, failed(action, "It isn't installed.")));
    };
    let program = place.path.to_string_lossy().into_owned();
    let args: Vec<String> = sign_in.args.iter().map(|arg| arg.to_string()).collect();
    let ended = follow(recipe, action, &program, &args, env, SIGN_IN_LIMIT, &say).await;
    let step = match ended {
        Ended::Busy => return,
        Ended::Stopped => RequirementStep::Cancelled,
        Ended::Late => failed(action, "The sign-in took too long; try it again."),
        Ended::Unrun(why) => failed(action, &why),
        Ended::Done(true, _) => RequirementStep::Done { action },
        Ended::Done(false, said) => failed(
            action,
            &terminal::failure_words(&said)
                .unwrap_or_else(|| "The sign-in didn't finish.".to_string()),
        ),
    };
    say(told(recipe.id, step));
}

/// Stops what is going on with a requirement, if anything is.
pub fn cancel(id: &str) {
    if let Some(run) = RUNS.lock().unwrap().get(id) {
        run.stop.notify_one();
    }
}

fn told(id: &str, step: RequirementStep) -> ServerMessage {
    ServerMessage::RequirementStep {
        id: id.to_string(),
        step,
    }
}

fn failed(action: RequirementAction, message: &str) -> RequirementStep {
    RequirementStep::Failed {
        action,
        message: message.to_string(),
    }
}

/// How something that was run ended.
enum Ended {
    /// Well or not, and what it said.
    Done(bool, Vec<String>),
    Stopped,
    Late,
    /// It could not be run.
    Unrun(String),
    /// Something else is going on with it already.
    Busy,
}

/// Runs a command for a requirement, one at a time for each, and tells how far it is as it prints.
async fn follow(
    recipe: &'static Recipe,
    action: RequirementAction,
    program: &str,
    args: &[String],
    env: &Env,
    limit: Duration,
    say: &impl Fn(ServerMessage),
) -> Ended {
    let stop = Arc::new(tokio::sync::Notify::new());
    {
        let mut runs = RUNS.lock().unwrap();
        if runs.contains_key(recipe.id) {
            return Ended::Busy;
        }
        let step = RequirementStep::Running { action, line: None };
        let stop = stop.clone();
        runs.insert(recipe.id, Run { step, stop });
    }
    let _over = Over(recipe.id);
    let tell = |step: RequirementStep| {
        if let Some(run) = RUNS.lock().unwrap().get_mut(recipe.id) {
            run.step = step.clone();
        }
        say(told(recipe.id, step));
    };
    tell(RequirementStep::Running { action, line: None });

    let (lines_tx, mut lines_rx) = tokio::sync::mpsc::unbounded_channel::<String>();
    let (child, mut killer) = match terminal::spawn(program, args, env, lines_tx) {
        Ok(spawned) => spawned,
        Err(error) => return Ended::Unrun(format!("Couldn't run {program}: {error:#}")),
    };
    let pid = child.process_id();
    let mut waited = tokio::task::spawn_blocking(move || {
        let mut child = child;
        child.wait()
    });
    let mut said: Vec<String> = Vec::new();
    let mut page = Page::default();
    let mut open = true;
    let deadline = tokio::time::Instant::now() + limit;
    let done = loop {
        tokio::select! {
            line = lines_rx.recv(), if open => match line {
                Some(line) => {
                    if let Some(step) = read(recipe, action, &line, &mut page) {
                        tell(step);
                    }
                    said.push(line);
                }
                None => open = false,
            },
            done = &mut waited => break done,
            _ = stop.notified() => {
                end(pid, &mut *killer);
                return Ended::Stopped;
            }
            _ = tokio::time::sleep_until(deadline) => {
                end(pid, &mut *killer);
                return Ended::Late;
            }
        }
    };
    while let Ok(line) = lines_rx.try_recv() {
        said.push(line);
    }
    match done {
        Ok(Ok(status)) => Ended::Done(status.success(), said),
        Ok(Err(error)) => Ended::Unrun(format!("Couldn't follow it: {error}")),
        Err(error) => Ended::Unrun(format!("Couldn't follow it: {error}")),
    }
}

/// What a sign-in has printed so far of where to go.
#[derive(Default)]
struct Page {
    /// It has said that the page comes next: a link before that is something else.
    due: bool,
    url: Option<String>,
}

/// What a line says of how far it is. A sign-in says the page to open and the code it shows there.
fn read(
    recipe: &Recipe,
    action: RequirementAction,
    line: &str,
    page: &mut Page,
) -> Option<RequirementStep> {
    let text = line.trim_matches(|c: char| !c.is_alphanumeric() && !c.is_ascii_punctuation());
    if text.is_empty() {
        return None;
    }
    if action == RequirementAction::Install {
        let line = Some(text.to_string());
        return Some(RequirementStep::Running { action, line });
    }
    let sign_in = recipe.sign_in.as_ref()?;
    page.due |= text.contains(sign_in.page_after);
    if !page.due {
        return None;
    }
    if page.url.is_none() {
        page.url = terminal::first_url(line);
        let url = page.url.clone()?;
        return Some(RequirementStep::Page { url, code: None });
    }
    let (_, code) = text.split_once(sign_in.code_after)?;
    let code = code.trim();
    (!code.is_empty()).then(|| RequirementStep::Page {
        url: page.url.clone().unwrap_or_default(),
        code: Some(code.to_string()),
    })
}

/// Takes a run off the list when it is over, however it ended.
struct Over(&'static str);

impl Drop for Over {
    fn drop(&mut self) {
        RUNS.lock().unwrap().remove(self.0);
    }
}

/// Ends a command and what it started: it leads a session of its own, so the group is all of it.
fn end(pid: Option<u32>, killer: &mut dyn portable_pty::ChildKiller) {
    #[cfg(unix)]
    if let Some(pid) = pid.and_then(|pid| libc::pid_t::try_from(pid).ok())
        && pid > 1
    {
        // SAFETY: only sends a signal, to the group of a child this started.
        unsafe { libc::killpg(pid, libc::SIGTERM) };
    }
    #[cfg(not(unix))]
    let _ = pid;
    let _ = killer.kill();
}

/// Where a program was found, and whether the agents find it by name alone.
struct Place {
    program: &'static str,
    path: PathBuf,
    on_path: bool,
}

impl Place {
    /// What an agent is told to run: its name where that is enough, else where it is.
    fn command(&self) -> String {
        match self.on_path {
            true => self.program.to_string(),
            false => self.path.to_string_lossy().into_owned(),
        }
    }
}

/// Where a requirement is, when it is there and of use.
async fn find(recipe: &'static Recipe, env: &Env) -> Option<Place> {
    let place = locate(recipe, env)?;
    match &recipe.probe {
        Some(probe) => {
            let said = output(&place.path, probe.args, env).await?;
            (probe.ok)(&said).then_some(place)
        }
        None => Some(place),
    }
}

fn locate(recipe: &'static Recipe, env: &Env) -> Option<Place> {
    let place = |path, on_path| Place {
        program: recipe.program,
        path,
        on_path,
    };
    if let Some(path) = on_path(recipe.program, env) {
        return Some(place(path, true));
    }
    let home = value(env, "HOME").or_else(|| value(env, "USERPROFILE"))?;
    recipe
        .dirs
        .iter()
        .map(|dir| match dir.strip_prefix("~/") {
            Some(rest) => Path::new(home).join(rest),
            None => PathBuf::from(dir),
        })
        .find_map(|dir| program_in(&dir, recipe.program))
        .map(|path| place(path, false))
}

fn on_path(program: &str, env: &Env) -> Option<PathBuf> {
    std::env::split_paths(value(env, "PATH")?).find_map(|dir| program_in(&dir, program))
}

fn program_in(dir: &Path, program: &str) -> Option<PathBuf> {
    let endings: &[&str] = match cfg!(windows) {
        true => &[".exe", ".cmd", ".bat"],
        false => &[""],
    };
    endings
        .iter()
        .map(|ending| dir.join(format!("{program}{ending}")))
        .find(|path| crate::system::is_executable(path))
}

fn value<'a>(env: &'a Env, key: &str) -> Option<&'a str> {
    env.iter()
        .find(|(name, _)| name == key)
        .map(|(_, value)| value.as_str())
}

/// What a program prints, when it ends in time.
async fn output(program: &Path, args: &[&str], env: &Env) -> Option<String> {
    let mut command = tokio::process::Command::new(program);
    command
        .args(args)
        .env_clear()
        .envs(env.iter().map(|(key, value)| (key, value)))
        .current_dir("/")
        .stdin(std::process::Stdio::null())
        .kill_on_drop(true);
    let output = tokio::time::timeout(STATUS_LIMIT, command.output())
        .await
        .ok()?
        .ok()?;
    Some(String::from_utf8_lossy(&output.stdout).into_owned())
}

#[cfg(all(test, unix))]
mod tests;
