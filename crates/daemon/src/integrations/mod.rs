//! An agent's MCP servers ("integrations") per account. Each agent keeps its own list in its own
//! file, in its own format, behind [`McpConfig`] (one per provider, in `providers/<agent>/mcp.rs`);
//! this module lists and changes them in one shape, keeps aside the ones turned off when the
//! agent's file has no switch of its own, asks the agent's CLI how each stands, and signs the
//! agent in to one. Only the account's own list is changed: what projects, plugins and claude.ai
//! add to it is shown beside it.

use std::collections::{BTreeMap, HashMap};
use std::hash::{BuildHasher, RandomState};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{LazyLock, Mutex};
use std::time::{Duration, Instant};

use soromi_protocol::{
    Integration, IntegrationArgEdit, IntegrationEdit, IntegrationScope, IntegrationSpec,
    IntegrationStatus, IntegrationTransport, IntegrationValueEdit,
};

mod device;
pub mod json;
mod login;
mod mask;
mod parked;
pub mod requirements;
pub(crate) mod store;
mod terminal;

pub use device::for_device;
pub use login::login;

/// How long the agent's CLI gets to say how its servers stand (Claude's check starts each local
/// server, which can take a while).
const HEALTH_LIMIT: Duration = Duration::from_secs(45);
/// How long what it said is answered from, before asking again. Asking is not free: Claude's check
/// starts each local server, and the settings list every account at once.
const HEALTH_FRESH: Duration = Duration::from_secs(5 * 60);
/// How many of the agents' CLIs are asked at a time.
const ASKING: usize = 2;
const LOGOUT_LIMIT: Duration = Duration::from_secs(20);

/// One server in an agent's file: its name, what Soromi makes of it, whether the file has it on,
/// the names of its settings Soromi knows nothing of, and its own text (for an agent whose entries
/// are kept aside, what puts it back as it was).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Entry {
    pub name: String,
    pub spec: IntegrationSpec,
    pub enabled: bool,
    pub extras: Vec<String>,
    pub raw: String,
}

/// A server one project has: for sessions at `dir` (or the repository there), or for `below` ones
/// anywhere under it too.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProjectEntry {
    pub entry: Entry,
    pub dir: PathBuf,
    pub file: PathBuf,
    pub below: bool,
}

/// How the agent's CLI says a server stands, and its words when it does not stand well.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Health {
    pub status: IntegrationStatus,
    pub detail: Option<String>,
}

/// What a running session of the agent said of a server when it connected: how it stood, and the
/// tools it offered.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SeenServer {
    pub name: String,
    pub status: IntegrationStatus,
    pub tools: Vec<String>,
}

/// An agent's own way of keeping MCP servers: the file, its spelling of a server, which transports
/// it takes, and the CLI commands that report on and sign in to them. Changes are made on the
/// file's text, keeping everything else in it. A change in an agent's format touches only its own
/// adapter.
pub trait McpConfig: Send + Sync {
    /// The file the account's servers live in. `bound` says whether the agent is told its config
    /// dir (by its env var) or uses its own default.
    fn file(&self, config_dir: &Path, bound: bool) -> PathBuf;
    /// Whether the agent takes `<file>.lock` when it writes the file.
    fn locks(&self) -> bool {
        false
    }
    /// Whether the agent reaches servers this way.
    fn supports(&self, transport: IntegrationTransport) -> bool;
    /// Whether the agent can be told which client to sign in to a server as.
    fn takes_client(&self) -> bool {
        false
    }
    /// The account's servers.
    fn read(&self, text: &str) -> anyhow::Result<Vec<Entry>>;
    /// The text with a server put in, over one of that name.
    fn write(&self, text: &str, name: &str, spec: &IntegrationSpec) -> anyhow::Result<String>;
    /// The text with an entry put back as it was read (for an agent without a switch).
    fn write_raw(&self, _text: &str, _name: &str, _raw: &str) -> anyhow::Result<String> {
        anyhow::bail!("this agent's file turns servers off in place")
    }
    /// `to` with a server of `from`, another account's file, as it is there, but on; `None` when it
    /// is not in `from` (for an agent whose file has a switch: any other's goes by its entry).
    fn carry(&self, _from: &str, _to: &str, _name: &str) -> anyhow::Result<Option<String>> {
        Ok(None)
    }
    /// The text with parts of a server changed.
    fn edit(&self, text: &str, name: &str, edit: &IntegrationEdit) -> anyhow::Result<String>;
    /// The text with a server taken out; `None` when it is not there.
    fn remove(&self, text: &str, name: &str) -> anyhow::Result<Option<String>>;
    /// Whether the file itself can mark a server off (else Soromi keeps the server aside).
    fn has_switch(&self) -> bool {
        false
    }
    /// The text with a server marked on or off, for an agent whose file can.
    fn set_enabled(&self, _: &str, _: &str, _: bool) -> anyhow::Result<Option<String>> {
        Ok(None)
    }
    /// The servers projects have: those the account's file keeps for them, and those in files of
    /// their own around `dirs`. One that cannot be read is passed over.
    fn projects(&self, text: &str, file: &Path, dirs: &[PathBuf]) -> Vec<ProjectEntry>;
    /// The projects each of the account's servers is turned off in, by name.
    fn off_in(&self, _text: &str) -> HashMap<String, Vec<String>> {
        HashMap::new()
    }
    /// The CLI arguments that report how each server stands.
    fn health_args(&self) -> &'static [&'static str];
    /// What that command's output says of each server, by name.
    fn parse_health(&self, output: &str) -> HashMap<String, Health>;
    /// What else that command names, besides the files' servers.
    fn elsewhere(&self, _name: &str) -> Option<IntegrationScope> {
        None
    }
    /// The CLI arguments that sign the agent in to a server, and out of it.
    fn login_args(&self, name: &str) -> Vec<String>;
    fn logout_args(&self, name: &str) -> Vec<String>;
    /// Whether the sign-out left nothing behind, from how it ended and what it printed.
    fn signed_out(&self, success: bool, _output: &str) -> bool {
        success
    }
}

/// An agent's integrations for one account: where they are, and how to run the agent's CLI there.
#[derive(Clone)]
pub struct Target {
    pub agent: String,
    pub account: String,
    /// The agent's executable (`claude`), found on the launch `PATH` in `env`.
    pub command: String,
    pub config: &'static dyn McpConfig,
    /// The account's own list.
    pub file: PathBuf,
    /// The environment sessions of this account run under (its config dir bound, `PATH` resolved).
    pub env: Vec<(String, String)>,
    /// The folders whose project servers to look for.
    pub dirs: Vec<PathBuf>,
}

impl Target {
    /// For a provider's agent as it runs under `env`; `None` when Soromi does not manage its
    /// integrations. `file` stands in for the agent's own, in tests.
    pub fn new(
        provider: &dyn crate::providers::Provider,
        account: &str,
        env: Vec<(String, String)>,
        dirs: Vec<PathBuf>,
        file: Option<PathBuf>,
    ) -> Option<Self> {
        Some(Self {
            agent: provider.key().to_string(),
            account: account.to_string(),
            command: provider.command().to_string(),
            config: provider.mcp()?,
            file: file.or_else(|| file_of(provider, Some(&env)))?,
            env,
            dirs,
        })
    }

    /// The agent's file, with the home folder as `~`.
    pub fn display_path(&self) -> String {
        display_path(&self.file)
    }

    fn text(&self) -> Result<String, String> {
        store::text(&self.file).map_err(|error| self.unreadable(&error))
    }

    fn unreadable(&self, error: &anyhow::Error) -> String {
        format!("Couldn't read {}: {error:#}", self.display_path())
    }

    /// Changes the agent's file. What is refused of the change comes back as it is; what goes
    /// wrong with the file, with the file's name.
    fn update(
        &self,
        mut change: impl FnMut(&str) -> anyhow::Result<Option<String>>,
    ) -> Result<(), String> {
        store::update(&self.file, self.config.locks(), &mut change).map_err(|error| {
            match error.downcast_ref::<Refused>() {
                Some(Refused(why)) => why.clone(),
                None => format!("Couldn't change {}: {error:#}", self.display_path()),
            }
        })
    }
}

/// A change that is not made, in words for the person.
#[derive(Debug)]
pub struct Refused(pub String);

impl std::fmt::Display for Refused {
    fn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}

impl std::error::Error for Refused {}

pub fn refused<T>(why: impl Into<String>) -> anyhow::Result<T> {
    Err(Refused(why.into()).into())
}

/// The file a provider's agent keeps its integrations in when run under `env` (the daemon's own
/// when `None`).
pub fn file_of(
    provider: &dyn crate::providers::Provider,
    env: Option<&[(String, String)]>,
) -> Option<PathBuf> {
    let var = provider.config_env_var();
    let bound = match env {
        Some(env) => env
            .iter()
            .any(|(key, value)| key == var && !value.is_empty()),
        None => std::env::var(var).is_ok_and(|value| !value.is_empty()),
    };
    let dir = crate::providers::config_dir_of(provider, env);
    Some(provider.mcp()?.file(&dir, bound))
}

/// A path with the home folder as `~`, for showing.
pub fn display_path(path: &Path) -> String {
    let shown = path.to_string_lossy().into_owned();
    match dirs::home_dir() {
        Some(home) => match path.strip_prefix(&home) {
            Ok(rest) if rest.as_os_str().is_empty() => "~".to_string(),
            Ok(rest) => format!("~/{}", rest.to_string_lossy()),
            Err(_) => shown,
        },
        None => shown,
    }
}

/// The account's own servers: the agent's file's, then the ones kept aside (off). One kept aside
/// under a name the file has again is hidden, not doubled.
fn entries(target: &Target, text: &str) -> Result<Vec<Entry>, String> {
    let mut found = target
        .config
        .read(text)
        .map_err(|error| target.unreadable(&error))?;
    if target.config.has_switch() {
        return Ok(found);
    }
    adopt_parked(target).map_err(|error| format!("Couldn't read Soromi's own list: {error:#}"))?;
    let aside = parked::of(&target.file)
        .map_err(|error| format!("Couldn't read Soromi's own list: {error:#}"))?;
    for (name, raw) in aside {
        if found.iter().any(|entry| entry.name == name) {
            continue;
        }
        if let Some(entry) = from_raw(target, &name, &raw) {
            found.push(Entry {
                enabled: false,
                ..entry
            });
        }
    }
    Ok(found)
}

fn from_raw(target: &Target, name: &str, raw: &str) -> Option<Entry> {
    let text = target.config.write_raw("", name, raw).ok()?;
    target.config.read(&text).ok()?.into_iter().next()
}

/// Servers an earlier build kept aside in the daemon's config move to their own file.
fn adopt_parked(target: &Target) -> anyhow::Result<()> {
    let key = format!("{}/{}", target.agent, target.account);
    for (name, spec) in crate::config::parked_integrations(&key) {
        let text = target.config.write("", &name, &spec)?;
        if let Some(entry) = target.config.read(&text)?.into_iter().next() {
            parked::put(&target.file, &name, &entry.raw)?;
        }
        crate::config::unpark_integration(&key, &name)?;
    }
    Ok(())
}

/// What there is to show for a target, and anything to say about it.
pub struct Listing {
    pub items: Vec<Integration>,
    pub note: Option<String>,
}

/// The target's integrations as the settings list them, from what the agent's CLI last said of
/// them (asked again when `fresh`, or when it has not been asked in a while).
pub async fn list(target: &Target, fresh: bool) -> Result<Listing, String> {
    let (health, note) = match health_of(target, fresh).await {
        Ok(health) => (health, None),
        Err(why) => (last_health(target), Some(why)),
    };
    // Read only now: a change may have been made while the agent was asked.
    let target = target.clone();
    let items = tokio::task::spawn_blocking(move || assemble(&target, &health))
        .await
        .map_err(|error| error.to_string())??;
    Ok(Listing { items, note })
}

/// The same, without asking the agent's CLI: from what it last said, or nothing. For the quick
/// answer right after a change, before the fresh one.
pub fn list_cached(target: &Target) -> Result<Vec<Integration>, String> {
    assemble(target, &last_health(target))
}

fn assemble(target: &Target, health: &HashMap<String, Health>) -> Result<Vec<Integration>, String> {
    let text = target.text()?;
    let own = entries(target, &text)?;
    let projects = target.config.projects(&text, &target.file, &target.dirs);
    let mut off_in = target.config.off_in(&text);
    let seen = SEEN
        .lock()
        .unwrap()
        .get(&target.file)
        .cloned()
        .unwrap_or_default();
    // Which project's server, if any, a session's was: an account's and a project's may share a
    // name, and what one offers is not the other's.
    let mut latest: HashMap<(Option<usize>, &str), &Sighting> = HashMap::new();
    for ((cwd, name), sighting) in &seen {
        let whose = project_at(&projects, cwd, name);
        let known = latest.entry((whose, name)).or_insert(sighting);
        if sighting.order > known.order {
            *known = sighting;
        }
    }

    let mut items = Vec::new();
    for entry in own {
        let saw = latest.get(&(None, entry.name.as_str())).copied();
        let mut item = shown(&entry, saw);
        if entry.enabled
            && let Some(health) = health.get(&entry.name)
        {
            if health.status != IntegrationStatus::Unknown || health.detail.is_some() {
                item.status = health.status;
            }
            item.error = health.detail.as_deref().map(mask::words);
        }
        item.id = format!("account:{}", entry.name);
        item.source = target.display_path();
        item.off_in = off_in.remove(&entry.name).unwrap_or_default();
        items.push(item);
    }
    let known: Vec<String> = items.iter().map(|item| item.name.clone()).collect();
    for (at, project) in projects.iter().enumerate() {
        let saw = latest
            .get(&(Some(at), project.entry.name.as_str()))
            .copied();
        let mut item = shown(&project.entry, saw);
        let dir = display_path(&project.dir);
        item.id = format!("project:{}:{dir}:{}", project.below, project.entry.name);
        item.scope = IntegrationScope::Project;
        item.source = display_path(&project.file);
        item.project = Some(dir);
        items.push(item);
    }
    let mut rest: Vec<(&String, &Health)> = health.iter().collect();
    rest.sort_by_key(|(name, _)| name.to_lowercase());
    for (name, health) in rest {
        let Some(scope) = target.config.elsewhere(name) else {
            continue;
        };
        if known.contains(name) {
            continue;
        }
        items.push(Integration {
            id: format!("elsewhere:{name}"),
            name: name.clone(),
            scope,
            enabled: true,
            status: health.status,
            tools: latest
                .get(&(None, name.as_str()))
                .map(|saw| saw.server.tools.clone()),
            error: health.detail.as_deref().map(mask::words),
            ..Default::default()
        });
    }
    Ok(items)
}

fn shown(entry: &Entry, saw: Option<&Sighting>) -> Integration {
    let saw = saw.filter(|_| entry.enabled);
    Integration {
        name: entry.name.clone(),
        transport: entry.spec.transport,
        enabled: entry.enabled,
        status: saw.map(|saw| saw.server.status).unwrap_or_default(),
        tools: saw
            .map(|saw| saw.server.tools.clone())
            .filter(|tools| !tools.is_empty()),
        url: entry.spec.url.as_deref().map(mask::url),
        command: entry
            .spec
            .command
            .as_deref()
            .map(|command| mask::word(command).value),
        args: mask::args(&entry.spec.args),
        headers: entry.spec.headers.keys().cloned().collect(),
        env: entry.spec.env.keys().cloned().collect(),
        extras: entry.extras.clone(),
        revision: revision(entry),
        ..Default::default()
    }
}

/// Stands for an entry as it is, within this daemon's life; nothing of it can be read back.
fn revision(entry: &Entry) -> String {
    static SALT: LazyLock<RandomState> = LazyLock::new(RandomState::new);
    format!("{:016x}", SALT.hash_one((&entry.raw, entry.enabled)))
}

/// The project server a session at `cwd` has under a name: its own first, then the nearest above.
fn project_at(projects: &[ProjectEntry], cwd: &Path, name: &str) -> Option<usize> {
    let repo = cwd.ancestors().find(|dir| dir.join(".git").exists());
    let named = || {
        projects
            .iter()
            .enumerate()
            .filter(move |(_, project)| project.entry.name == name)
    };
    named()
        .find(|(_, p)| !p.below && (p.dir == cwd || Some(p.dir.as_path()) == repo))
        .or_else(|| {
            named()
                .filter(|(_, p)| p.below && cwd.starts_with(&p.dir))
                .max_by_key(|(_, p)| p.dir.components().count())
        })
        .map(|(at, _)| at)
}

/// One change at a time, over the agent's file and the ones kept aside together.
static CHANGING: Mutex<()> = Mutex::new(());

fn changing() -> std::sync::MutexGuard<'static, ()> {
    CHANGING.lock().unwrap_or_else(|held| held.into_inner())
}

fn own_list(error: anyhow::Error) -> String {
    format!("Couldn't change Soromi's own list: {error:#}")
}

/// Adds a server to the agent's file (over one of that name, and out of the ones kept aside).
pub fn add(target: &Target, name: &str, spec: &IntegrationSpec) -> Result<(), String> {
    let _one = changing();
    put(target, name, spec)
}

fn put(target: &Target, name: &str, spec: &IntegrationSpec) -> Result<(), String> {
    check_name(name)?;
    check_spec(target, spec)?;
    target.update(|text| Ok(Some(target.config.write(text, name, spec)?)))?;
    if !target.config.has_switch() {
        parked::drop(&target.file, name).map_err(own_list)?;
    }
    forget(target, name);
    Ok(())
}

/// Changes parts of one of the account's servers, if it is still the one `expected` stands for.
pub fn edit(
    target: &Target,
    name: &str,
    expected: &str,
    edit: &IntegrationEdit,
) -> Result<(), String> {
    let _one = changing();
    let change = |text: &str| -> anyhow::Result<String> {
        let after = target.config.edit(text, name, edit)?;
        let entry = target
            .config
            .read(&after)?
            .into_iter()
            .find(|entry| entry.name == name);
        match entry {
            Some(entry) => check_spec(target, &entry.spec).or_else(refused)?,
            None => return refused("It can't be used changed that way."),
        }
        Ok(after)
    };
    let same = |entry: &Entry| {
        if revision(entry) == expected {
            Ok(())
        } else {
            refused("It was changed meanwhile. Close this and open it again.")
        }
    };
    let aside = if target.config.has_switch() {
        None
    } else {
        let listed = entries(target, &target.text()?)?;
        listed
            .into_iter()
            .find(|entry| entry.name == name && !entry.enabled)
    };
    if let Some(entry) = aside {
        let changed = (|| {
            same(&entry)?;
            let text = change(&target.config.write_raw("", name, &entry.raw)?)?;
            let now = target.config.read(&text)?;
            parked::put(&target.file, name, &now[0].raw)
        })();
        changed.map_err(|error| error.to_string())?;
    } else {
        target.update(|text| {
            let found = target.config.read(text)?;
            match found.iter().find(|entry| entry.name == name) {
                Some(entry) => same(entry)?,
                None => return refused("It isn't there any more."),
            }
            Ok(Some(change(text)?))
        })?;
    }
    forget(target, name);
    Ok(())
}

/// Takes a server out of the agent's file and out of the ones kept aside, signing the agent out of
/// a remote one first (`sign_out`, which needs it in the file). Returns why it could not be signed
/// out, when it could not: the server is gone all the same.
pub fn remove(
    target: &Target,
    name: &str,
    sign_out: impl FnOnce(&Target, &str) -> Result<(), String>,
) -> Result<Option<String>, String> {
    let _one = changing();
    let listed = entries(target, &target.text()?)?;
    let Some(entry) = listed.into_iter().find(|entry| entry.name == name) else {
        return Ok(None);
    };
    let mut note = None;
    if entry.spec.transport != IntegrationTransport::Stdio {
        if !entry.enabled && !target.config.has_switch() {
            target.update(|text| Ok(Some(target.config.write_raw(text, name, &entry.raw)?)))?;
        }
        if let Err(why) = sign_out(target, name) {
            note = Some(format!(
                "Removed {name}, but its saved sign-in may still be there: {why}"
            ));
        }
    }
    target.update(|text| target.config.remove(text, name))?;
    if !target.config.has_switch() {
        parked::drop(&target.file, name).map_err(own_list)?;
    }
    forget(target, name);
    Ok(note)
}

/// Signs the agent out of a server, its own way.
pub async fn logout(target: &Target, name: &str) -> Result<(), String> {
    let args = target.config.logout_args(name);
    match tokio::time::timeout(LOGOUT_LIMIT, command(target, &args).output()).await {
        Ok(Ok(output)) => {
            let said = printed(&output);
            if target.config.signed_out(output.status.success(), &said) {
                Ok(())
            } else {
                let last = said.lines().map(str::trim).rfind(|line| !line.is_empty());
                Err(mask::words(last.unwrap_or("it didn't say why")))
            }
        }
        Ok(Err(error)) => Err(cannot_run(target, &error)),
        Err(_) => Err("signing out took too long".to_string()),
    }
}

/// Turns a server off or on. An agent whose file has a switch gets it flipped there; otherwise
/// the server moves, whole, out of the file into Soromi's keeping, and back. It is always in one
/// of the two, whatever goes wrong between.
pub fn set_enabled(target: &Target, name: &str, enabled: bool) -> Result<(), String> {
    let _one = changing();
    if target.config.has_switch() {
        target.update(|text| target.config.set_enabled(text, name, enabled))?;
    } else {
        let listed = entries(target, &target.text()?)?;
        let Some(entry) = listed.into_iter().find(|entry| entry.name == name) else {
            return Ok(());
        };
        if entry.enabled == enabled {
            return Ok(());
        }
        if enabled {
            target.update(|text| Ok(Some(target.config.write_raw(text, name, &entry.raw)?)))?;
            parked::drop(&target.file, name).map_err(own_list)?;
        } else {
            // From the text that is written, so a change made meanwhile is kept too.
            target.update(|text| {
                let found = target.config.read(text)?;
                if let Some(entry) = found.iter().find(|entry| entry.name == name) {
                    parked::put(&target.file, name, &entry.raw)?;
                }
                target.config.remove(text, name)
            })?;
        }
    }
    forget(target, name);
    Ok(())
}

/// Brings `from`'s servers over to `to`, each as `to`'s agent can take it: the ones named, or all
/// that are on. Returns what there is to say of the ones left out, or brought without some of their
/// settings; one asked for by name that cannot be brought is an error.
pub fn copy(
    from: &Target,
    to: &Target,
    names: Option<&[String]>,
) -> Result<Option<String>, String> {
    let _one = changing();
    let there: Vec<String> = entries(to, &to.text()?)?
        .into_iter()
        .map(|entry| entry.name)
        .collect();
    let (mut untaken, mut already, mut partly) = (Vec::new(), Vec::new(), Vec::new());
    for entry in entries(from, &from.text()?)? {
        let wanted = match names {
            Some(names) => names.contains(&entry.name),
            None => entry.enabled,
        };
        if !wanted {
            continue;
        }
        if there.contains(&entry.name) {
            already.push(entry.name);
        } else if check_name(&entry.name).is_err() || check_spec(to, &entry.spec).is_err() {
            untaken.push(entry.name);
        } else if from.agent == to.agent {
            // The same agent's: whole, whatever is in it.
            let text = from.text()?;
            to.update(|now| {
                if to.config.has_switch() {
                    to.config.carry(&text, now, &entry.name)
                } else {
                    Ok(Some(to.config.write_raw(now, &entry.name, &entry.raw)?))
                }
            })?;
            forget(to, &entry.name);
        } else {
            put(to, &entry.name, &entry.spec)?;
            if !entry.extras.is_empty() {
                partly.push(format!("{} ({})", entry.name, entry.extras.join(", ")));
            }
        }
    }
    let agent = agent_name(&to.agent);
    if names.is_some() {
        if let Some(name) = already.first() {
            return Err(format!("{} already has one called {name}.", to.account));
        }
        if let Some(name) = untaken.first() {
            return Err(format!("{agent} doesn't take {name}."));
        }
    }
    let said: Vec<String> = [
        (untaken, format!("Left out, as {agent} doesn't take them: ")),
        (
            already,
            "Left as they were, being there already: ".to_string(),
        ),
        (partly, "Brought without some settings: ".to_string()),
    ]
    .into_iter()
    .filter(|(names, _)| !names.is_empty())
    .map(|(names, words)| format!("{words}{}.", names.join(", ")))
    .collect();
    Ok((!said.is_empty()).then(|| said.join(" ")))
}

/// An argument list after an edit of it.
pub fn edited_args(now: &[String], edits: &[IntegrationArgEdit]) -> anyhow::Result<Vec<String>> {
    edits
        .iter()
        .map(|edit| match (&edit.value, edit.keep) {
            (Some(value), _) => Ok(value.clone()),
            (None, Some(at)) => match now.get(at as usize) {
                Some(arg) => Ok(arg.clone()),
                None => refused("An argument to keep isn't there any more."),
            },
            (None, None) => refused("Every argument needs a value."),
        })
        .collect()
}

/// The names to take out, and the values to set.
pub type ValueChanges<'a> = (Vec<String>, Vec<(&'a str, &'a str)>);

/// What to do to a map of headers or variables for an edit of it: the names to take out, and the
/// values to set. One not mentioned in either keeps its own.
pub fn edited_values<'a>(
    now: &BTreeMap<String, String>,
    edits: &'a [IntegrationValueEdit],
) -> anyhow::Result<ValueChanges<'a>> {
    let mut set = Vec::new();
    for (at, edit) in edits.iter().enumerate() {
        if edits[..at].iter().any(|other| other.name == edit.name) {
            return refused(format!("{} is there twice.", edit.name));
        }
        match &edit.value {
            Some(value) => set.push((edit.name.as_str(), value.as_str())),
            None if now.contains_key(&edit.name) => {}
            None => return refused(format!("Give {} a value.", edit.name)),
        }
    }
    let gone = now
        .keys()
        .filter(|name| !edits.iter().any(|edit| edit.name == **name))
        .cloned()
        .collect();
    Ok((gone, set))
}

/// What a session of the agent, at `cwd` and keeping its servers in `file`, said of them when it
/// connected: for the settings' tools (and a standing when the CLI has not been asked).
pub fn record_seen(file: &Path, cwd: &Path, servers: Vec<SeenServer>) {
    static ORDER: AtomicU64 = AtomicU64::new(0);
    if servers.is_empty() {
        return;
    }
    let order = ORDER.fetch_add(1, Ordering::Relaxed);
    let mut seen = SEEN.lock().unwrap();
    let known = seen.entry(file.to_path_buf()).or_default();
    for server in servers {
        let at = (cwd.to_path_buf(), server.name.clone());
        known.insert(at, Sighting { order, server });
    }
}

/// How each server stands, from the CLI: what it said within the last minute unless `fresh`, else
/// asked now; or why it could not be asked.
async fn health_of(target: &Target, fresh: bool) -> Result<HashMap<String, Health>, String> {
    if !fresh && health_fresh(target) {
        return Ok(last_health(target));
    }
    // One at a time for a file (accounts may share it), and few at once over all of them. Whoever
    // waited takes what was found meanwhile.
    let wanted = Instant::now();
    let turn = TURNS
        .lock()
        .unwrap()
        .entry(target.file.clone())
        .or_default()
        .clone();
    let _turn = turn.lock().await;
    let answered = |known: &Known| !fresh || known.asked.is_some_and(|asked| asked >= wanted);
    if health_fresh(target)
        && HEALTH
            .lock()
            .unwrap()
            .get(&target.file)
            .is_some_and(answered)
    {
        return Ok(last_health(target));
    }
    let _few = FEW.acquire().await;
    let asked = Instant::now();
    let args: Vec<String> = target
        .config
        .health_args()
        .iter()
        .map(|arg| arg.to_string())
        .collect();
    let output = match tokio::time::timeout(HEALTH_LIMIT, command(target, &args).output()).await {
        Ok(Ok(output)) => output,
        Ok(Err(error)) => return Err(cannot_run(target, &error)),
        Err(_) => {
            return Err(format!(
                "{} took too long to say how these stand.",
                agent_name(&target.agent)
            ));
        }
    };
    let said = printed(&output);
    let health = target.config.parse_health(&said);
    if !output.status.success() && health.is_empty() {
        return Err(format!(
            "{} couldn't say how these stand.",
            agent_name(&target.agent)
        ));
    }
    let mut cache = HEALTH.lock().unwrap();
    let known = cache.entry(target.file.clone()).or_default();
    // Not over what is newer, nor as fresh when something changed since it was asked.
    if known.asked.is_none_or(|at| at <= asked) {
        known.health = health.clone();
        known.asked = Some(asked);
        if known.changed.is_none_or(|at| at <= asked) {
            known.fresh = Some(Instant::now());
        }
    }
    Ok(health)
}

/// Whether the agent's CLI was asked about the target's servers lately, so a
/// listing answers at once rather than asking again.
pub fn health_fresh(target: &Target) -> bool {
    HEALTH
        .lock()
        .unwrap()
        .get(&target.file)
        .and_then(|known| known.fresh)
        .is_some_and(|at| at.elapsed() < HEALTH_FRESH)
}

fn last_health(target: &Target) -> HashMap<String, Health> {
    HEALTH
        .lock()
        .unwrap()
        .get(&target.file)
        .map(|known| known.health.clone())
        .unwrap_or_default()
}

/// What was known of a server is not, once it changed.
fn forget(target: &Target, name: &str) {
    forget_health(&target.file);
    if let Some(known) = HEALTH.lock().unwrap().get_mut(&target.file) {
        known.health.remove(name);
    }
    if let Some(seen) = SEEN.lock().unwrap().get_mut(&target.file) {
        seen.retain(|(_, seen), _| seen != name);
    }
}

fn forget_health(file: &Path) {
    let mut cache = HEALTH.lock().unwrap();
    let known = cache.entry(file.to_path_buf()).or_default();
    known.fresh = None;
    known.changed = Some(Instant::now());
}

/// The agent's CLI, run as the account's sessions run it: its environment, with nothing on stdin.
/// From nowhere in particular, so that only the account's own servers answer to their names.
fn command(target: &Target, args: &[String]) -> tokio::process::Command {
    let mut cmd = tokio::process::Command::new(&target.command);
    cmd.args(args)
        .env_clear()
        .envs(target.env.iter().map(|(key, value)| (key, value)))
        .current_dir("/")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    cmd
}

fn printed(output: &std::process::Output) -> String {
    format!(
        "{}\n{}",
        String::from_utf8_lossy(&output.stdout),
        String::from_utf8_lossy(&output.stderr)
    )
}

fn cannot_run(target: &Target, error: &std::io::Error) -> String {
    if error.kind() == std::io::ErrorKind::NotFound {
        format!(
            "The {} command isn't installed on this computer.",
            target.command
        )
    } else {
        format!("Couldn't run {}: {error}", target.command)
    }
}

/// A server's name as every agent's file takes it: letters, digits, `.`, `_`, `-`.
fn check_name(name: &str) -> Result<(), String> {
    let fine = !name.is_empty()
        && name.len() <= 64
        && !name.starts_with('-')
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'));
    if fine {
        Ok(())
    } else {
        Err("Name it with letters, digits, dots, dashes or underscores.".to_string())
    }
}

fn check_spec(target: &Target, spec: &IntegrationSpec) -> Result<(), String> {
    if !target.config.supports(spec.transport) {
        let how = match spec.transport {
            IntegrationTransport::Http => "remote servers",
            IntegrationTransport::Sse => "the older SSE transport",
            IntegrationTransport::Stdio => "local commands",
        };
        return Err(format!("{} doesn't take {how}.", agent_name(&target.agent)));
    }
    match spec.transport {
        IntegrationTransport::Http | IntegrationTransport::Sse => {
            let url = spec.url.as_deref().unwrap_or("").trim();
            // Claude fills in `${NAME}` itself.
            if !["https://", "http://", "${"]
                .iter()
                .any(|start| url.starts_with(start))
            {
                return Err("Give the server's address, starting with https://.".to_string());
            }
        }
        IntegrationTransport::Stdio => {
            if spec.command.as_deref().unwrap_or("").trim().is_empty() {
                return Err("Give the command that runs the server.".to_string());
            }
        }
    }
    if spec.client.is_some() && !target.config.takes_client() {
        return Err(format!(
            "{} can't sign in to this one yet: it only takes clients it knows.",
            agent_name(&target.agent)
        ));
    }
    let mut names = spec.headers.keys().chain(spec.env.keys());
    if names.any(|key| key.trim().is_empty()) {
        return Err("Every header and variable needs a name.".to_string());
    }
    Ok(())
}

fn agent_name(agent: &str) -> String {
    let mut chars = agent.chars();
    match chars.next() {
        Some(first) => first.to_uppercase().collect::<String>() + chars.as_str(),
        None => String::new(),
    }
}

/// What an agent's CLI last said of a file's servers: when it was asked, when a server last
/// changed, and when what it said became known (`None` once it no longer holds).
#[derive(Default)]
struct Known {
    health: HashMap<String, Health>,
    asked: Option<Instant>,
    changed: Option<Instant>,
    fresh: Option<Instant>,
}
static HEALTH: LazyLock<Mutex<HashMap<PathBuf, Known>>> = LazyLock::new(Default::default);
type Turns = HashMap<PathBuf, std::sync::Arc<tokio::sync::Mutex<()>>>;
static TURNS: LazyLock<Mutex<Turns>> = LazyLock::new(Default::default);
static FEW: tokio::sync::Semaphore = tokio::sync::Semaphore::const_new(ASKING);

#[derive(Debug, Clone)]
struct Sighting {
    order: u64,
    server: SeenServer,
}
/// What sessions saw, by the agent's file, then where the session ran and the server's name.
type Seen = HashMap<(PathBuf, String), Sighting>;
static SEEN: LazyLock<Mutex<HashMap<PathBuf, Seen>>> = LazyLock::new(Default::default);

#[cfg(test)]
mod tests;
