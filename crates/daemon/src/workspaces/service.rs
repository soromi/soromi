use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use soromi_protocol::{
    AgentAccount, ChatFile, DirEntry, KeepAwakeMode, PastConversation, PermissionMode, SessionMode,
    SessionSummary, ShellSummary, Status, SubAgent, ToolKind, WorkspaceSummary,
};
use tokio::sync::{broadcast, watch};

use crate::accounts::loader::{accounts_dir, load_account_profile};
use crate::accounts::resolver::{expand_home, resolve_launch_env};
use crate::accounts::sign_in::SignIns;
use crate::browser::service::BrowserService;
use crate::files::directory::list_directory;
use crate::files::paths::resolve_within;
use crate::files::reader::{FileRead, read_file_within, write_file_within};
use crate::files::watcher::DirectoryWatcher;
use crate::home::soromi_home;
use crate::keep_awake::controller::KeepAwakeController;
use crate::models::ModelsService;
use crate::notifications::controller::{Audience, NotificationController};
use crate::sessions::chat::ChatSession;
use crate::sessions::exec_chat::ExecChatSession;
use crate::sessions::manager::SessionManager;
use crate::sessions::queue::TurnQueues;
use crate::sessions::session::{Session, SessionOptions};
use crate::sessions::stream_json::StreamJsonSession;
use crate::sound::player::{Cue, SoundPlayer, cue_for};
use crate::updates::UpdateInfo;
use crate::workspaces::agent_command::parse_agent_command;
use crate::workspaces::config::{PersistedSpace, SessionSpec, Workspace, normalize_color};
use crate::workspaces::space_store::{load_spaces, save_spaces};
use crate::workspaces::workspace_loader::load_workspace;

/// The account that is the agent's own default, with no profile of its own.
const DEFAULT_ACCOUNT: &str = "personal";

struct WorkspaceMeta {
    folders: Vec<String>,
    root: String,
    /// Which account each agent runs under (one entry per agent).
    accounts: Vec<AgentAccount>,
    /// Ordered tabs; each is a live PTY keyed in the session manager by its id.
    sessions: Vec<SessionSpec>,
    /// Instructions appended to the agent's system prompt for sessions started here.
    instructions: Option<String>,
    /// Its color, `#rrggbb`, when one was chosen.
    color: Option<String>,
}

pub struct CreateSpaceInput {
    pub name: String,
    pub root: String,
    pub agent: String,
    pub account: String,
    pub folders: Option<Vec<String>>,
    /// Every agent and the account it runs under; `None` for `agent` under `account` alone.
    pub accounts: Option<Vec<AgentAccount>>,
    pub color: Option<String>,
}

pub struct OpenResult {
    pub workspace: String,
    pub warning: Option<String>,
}

/// What changed, so a viewport is told only that. Sent on the hub's change channel.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Change {
    /// The set of workspaces or sessions, or their saved settings: the whole list is stale.
    Structure,
    /// One session's live state (status, activity, sub-agents, context usage).
    Session(String),
    /// App-wide state outside the workspace list (keep-awake, an available update).
    Global,
}

/// Renames a paired device's record (the pairing service's), given its id and the name it gave.
pub type DeviceNamer = Arc<dyn Fn(&str, &str) + Send + Sync>;

/// A viewport attached to the daemon: the desktop app, or one of a paired device's links.
struct Viewer {
    id: u64,
    /// Shown to the other viewports while this one is in control.
    name: String,
    /// The paired device this is a link of, if it is one.
    device: Option<String>,
}

/// Creates and owns spaces. Spaces are created in-app and persisted under `~/.soromi/`, so
/// they restore when the daemon restarts. A workspace holds one or more terminal sessions
/// (tabs); each session's account is resolved from the workspace's per-agent account bindings.
/// `open_workspace` imports an optional `soromi.space.json`. A missing account profile is
/// non-fatal (runs under the base env with a warning). Interior-mutable and `Arc`-shared.
pub struct WorkspaceService {
    manager: SessionManager,
    metadata: Mutex<Vec<(String, WorkspaceMeta)>>,
    notifications: Arc<NotificationController>,
    keep_awake: Arc<KeepAwakeController>,
    sound: Arc<dyn SoundPlayer>,
    change_tx: broadcast::Sender<Change>,
    /// A newer release than the running build, once the update check finds one.
    update: Mutex<Option<UpdateInfo>>,
    /// Where the person is, which decides who a banner is for: at the app on this computer, on a
    /// paired device, or neither. Shared (`Arc`) so background status watchers can read it from
    /// their own tasks.
    presence: Arc<Presence>,
    /// PATH to launch sessions with, when the process's own PATH is too narrow (a GUI-launched
    /// app has no shell PATH). The shell resolves it and passes it here; `None` keeps the
    /// process PATH (a terminal-launched daemon already has the full one).
    launch_path: Option<String>,
    /// Watches the directories the file tree shows; announces which one changed on `dir_change_tx`.
    watcher: DirectoryWatcher,
    /// `(workspace, path)` of a directory that changed on disk, for viewports to re-list.
    dir_change_tx: broadcast::Sender<(String, String)>,
    /// A session id whose agent was just relaunched, for viewports to re-attach.
    reset_tx: broadcast::Sender<String>,
    /// Cached usage per account config dir (`expiry`, resolved entry). `None` = nothing to show.
    /// Avoids hitting the provider APIs on every popup open; a manual refresh skips it.
    usage_cache: Mutex<HashMap<String, (Instant, Option<soromi_protocol::AgentUsage>)>>,
    /// The viewport that currently controls the terminals (`None` = none attached). Only its input
    /// and resizes apply; others see a takeover. Auto-passed to a remaining viewer when it leaves.
    controller: Mutex<Option<u64>>,
    /// Attached viewports, in join order, for control transfer + the takeover label.
    viewers: Mutex<Vec<Viewer>>,
    /// The names paired devices gave themselves this run, by device id: a link that registers
    /// later is shown under it, not under the name it was dialed with.
    device_names: Mutex<HashMap<String, String>>,
    /// Hands a device's name on to its record; set by the pairing service.
    device_namer: Mutex<Option<DeviceNamer>>,
    /// The paired device whose last link left while it was in control. Control went to another
    /// viewport so nothing was left undriven, and goes back when the device returns, however long
    /// that takes: a phone's app is cut off whenever it is put behind another one, and coming back
    /// to it is not a reason to have lost the sessions it was driving. It stops being owed once
    /// someone else drives (see [`Self::drives`]) or takes control.
    control_owed: Mutex<Option<String>>,
    /// Fires when control changes, so each viewport re-derives its own control state.
    control_tx: broadcast::Sender<()>,
    /// The relay paired devices reach this computer through, for their links to tell them (and
    /// to tell them again when it changes). Empty until the pairing service says.
    relay_tx: watch::Sender<String>,
    /// The accounts' agents being signed in from a viewport (see [`crate::accounts::sign_in`]).
    sign_ins: Arc<SignIns>,
    /// The models each agent offers, for the composer's picker.
    models: Arc<ModelsService>,
    /// The Browser tabs, and the browser behind them (see [`crate::browser`]).
    browser: Arc<BrowserService>,
    /// The plain shells open in each workspace, oldest first, as `(workspace, shell)`. Every
    /// viewport shows the same list; a shell leaves it when closed, when it exits, or with its
    /// workspace. Not persisted: the shells end with the daemon.
    shells: Mutex<Vec<(String, ShellSummary)>>,
    /// The last thing each session did, read from its transcript once on startup (keyed by session
    /// id). It's the subtitle a restored-but-not-yet-attached tab shows, so an old conversation reads
    /// as its last activity instead of "New session". A live tab's own activity takes precedence.
    restored_activity: Mutex<HashMap<String, String>>,
    /// What each session's conversation is about (its `topic`), by session id: the name its
    /// conversation was given or its first prompt, read on startup, or the first prompt sent to a
    /// fresh chat. A tab with no title of its own goes by it rather than by its account.
    topics: Mutex<HashMap<String, String>>,
    /// When each session's status last changed, in Unix seconds, by session id. Shared (`Arc`)
    /// with the status watchers, which mark it from their own tasks. A tab restored on startup
    /// starts from when its transcript was last written (`seed_restored_activity`).
    touched: Arc<Mutex<HashMap<String, u32>>>,
    /// The messages each chat session holds back while its agent works, sent one turn at a time as
    /// each turn ends. Shared with the chat watchers, which send them.
    queues: Arc<Mutex<TurnQueues>>,
    /// Itself, for what its tasks need to reach it by (a chat that learns its agent's conversation
    /// id). Set once it is made.
    this: std::sync::OnceLock<std::sync::Weak<Self>>,
}

/// How long a chat must stay idle after a turn ends before its next queued message goes out. A
/// message that steered the turn can come back as a turn of its own, a moment after the first one
/// ends; the queue waits for that rather than cut in.
const QUEUE_SETTLE: Duration = Duration::from_millis(600);

/// How many of a workspace's earlier conversations are listed, and found by a search.
const CONVERSATIONS_LISTED: usize = 100;
const CONVERSATIONS_FOUND: usize = 50;

/// How much of an earlier conversation's title names the tab that resumes it.
const RESUMED_TITLE_CHARS: usize = 40;

/// How long a stable usage result (fetched, scope-denied, or not signed in) stays cached.
const USAGE_TTL: Duration = Duration::from_secs(15 * 60);

/// A shorter cache for a temporary failure (rate limit / server error), so it recovers sooner.
const USAGE_TTL_TEMPORARY: Duration = Duration::from_secs(60);

impl WorkspaceService {
    /// Must be called within a tokio runtime: restoring spaces spawns their status watchers.
    pub fn new(
        notifications: Arc<NotificationController>,
        keep_awake: Arc<KeepAwakeController>,
        sound: Arc<dyn SoundPlayer>,
        launch_path: Option<String>,
    ) -> Arc<Self> {
        let models = ModelsService::new(launch_path.clone());
        let (change_tx, _) = broadcast::channel(64);
        let (dir_change_tx, _) = broadcast::channel(64);
        let (reset_tx, _) = broadcast::channel(64);
        let watcher = DirectoryWatcher::new(dir_change_tx.clone());
        let service = Arc::new(Self {
            manager: SessionManager::new(),
            metadata: Mutex::new(Vec::new()),
            notifications,
            keep_awake,
            sound,
            change_tx,
            update: Mutex::new(None),
            presence: Arc::new(Presence::default()),
            launch_path,
            watcher,
            dir_change_tx,
            reset_tx,
            usage_cache: Mutex::new(HashMap::new()),
            controller: Mutex::new(None),
            viewers: Mutex::new(Vec::new()),
            device_names: Mutex::new(HashMap::new()),
            device_namer: Mutex::new(None),
            control_owed: Mutex::new(None),
            control_tx: broadcast::channel(64).0,
            relay_tx: watch::channel(String::new()).0,
            sign_ins: Arc::new(SignIns::default()),
            models,
            browser: BrowserService::standard(),
            shells: Mutex::new(Vec::new()),
            restored_activity: Mutex::new(HashMap::new()),
            topics: Mutex::new(HashMap::new()),
            touched: Arc::new(Mutex::new(HashMap::new())),
            queues: Arc::new(Mutex::new(TurnQueues::default())),
            this: std::sync::OnceLock::new(),
        });
        let _ = service.this.set(Arc::downgrade(&service));
        // A Browser tab that moves changes the list every viewport shows.
        let tabs_of = Arc::downgrade(&service);
        service.browser.set_on_change(Arc::new(move || {
            if let Some(service) = tabs_of.upgrade() {
                service.emit_change();
            }
        }));
        // A banner about a session waiting on a tool request says what it asks, and can answer it.
        let sessions = Arc::downgrade(&service);
        service
            .notifications
            .set_approvals(Arc::new(move |session: &str| {
                sessions
                    .upgrade()?
                    .get_chat(session)?
                    .approval_snapshot()
                    .into_iter()
                    .last()
            }));
        // Agent-event hooks: listen on the socket the `hook` bridge delivers cues to.
        crate::hooks::listen::spawn(service.clone());
        let mut dirty = false;
        for mut space in load_spaces() {
            if migrate(&mut space) {
                dirty = true;
            }
            let kept = existing_folders(&space.root, &space.folders);
            if kept != space.folders {
                dirty = true;
                space.folders = kept;
            }
            // Lazy restore: register the tabs (so the sidebar shows them with their last activity),
            // but don't spawn a `claude` process per tab. Each backend is started on first attach
            // (`ensure_session`) - opening one tab shouldn't launch every other tab's agent.
            service.register_space(space);
        }
        // Persist once if any space was migrated or had folders that no longer exist on disk.
        if dirty {
            service.persist();
        }
        // Off the startup path, read each restored tab's last transcript activity so the sidebar
        // shows what it was doing rather than "New session"; refresh the rail once it's ready.
        let seeded = service.clone();
        // It reads whole transcripts, which can be very long: on a thread that may block.
        tokio::task::spawn_blocking(move || {
            seeded.seed_restored_activity();
            seeded.emit_change();
        });
        service
    }

    /// The file a session's agent keeps its conversation in, and its provider: for a tab whose
    /// transcript is being followed, that one; otherwise where the provider keeps the conversation
    /// the tab resumes. `None` for a provider that keeps none, or before it has written one.
    pub fn conversation_file(
        &self,
        session_id: &str,
    ) -> Option<(PathBuf, &'static dyn crate::providers::Provider)> {
        let (agent, convo_id, root, folders, account) = {
            let metadata = self.metadata.lock().unwrap();
            metadata.iter().find_map(|(_, meta)| {
                let spec = meta.sessions.iter().find(|spec| spec.id == session_id)?;
                Some((
                    spec.agent.clone(),
                    spec.resume_id.clone().unwrap_or_else(|| spec.id.clone()),
                    meta.root.clone(),
                    meta.folders.clone(),
                    session_account(&meta.accounts, spec),
                ))
            })?
        };
        let command = parse_agent_command(&agent)
            .map(|parsed| parsed.command)
            .unwrap_or_default();
        let provider = crate::providers::provider(basename(&command))?;
        if let Some(path) = self
            .get(session_id)
            .and_then(|session| session.transcript())
        {
            return Some((path, provider));
        }
        let config_dir = provider_config_dir(&account, provider);
        let (cwd, _) = session_dirs(&root, &folders);
        let path = provider
            .transcript_path(&config_dir, &cwd, &convo_id)
            .filter(|path| path.exists())?;
        Some((path, provider))
    }

    /// Where one of a session's background agents keeps its own conversation, by the id its
    /// `SubAgent` carries, with the provider that reads it.
    pub fn agent_log(
        &self,
        session_id: &str,
        agent: &str,
    ) -> Option<(PathBuf, &'static dyn crate::providers::Provider)> {
        let (transcript, provider) = self.conversation_file(session_id)?;
        let log = provider.agent_log_path(&transcript, agent)?;
        Some((log, provider))
    }

    /// Populates `restored_activity` by reading the tail of each session's transcript, `topics` from
    /// the conversation's name or first prompt, and `touched` from when that transcript was last
    /// written, so a restored tab says how long ago it was last at work (a status change since
    /// startup wins). Best-effort: a missing/unreadable transcript is simply skipped (that tab
    /// keeps the "New session" subtitle, its account's name, and no age).
    fn seed_restored_activity(&self) {
        // Snapshot what we need under the lock, then do the file reads without holding it.
        #[allow(clippy::type_complexity)]
        let sessions: Vec<(String, String, String, String, Vec<String>, String)> = {
            let metadata = self.metadata.lock().unwrap();
            metadata
                .iter()
                .flat_map(|(_, meta)| {
                    meta.sessions.iter().map(|spec| {
                        (
                            spec.id.clone(),
                            spec.agent.clone(),
                            spec.resume_id.clone().unwrap_or_else(|| spec.id.clone()),
                            meta.root.clone(),
                            meta.folders.clone(),
                            session_account(&meta.accounts, spec),
                        )
                    })
                })
                .collect()
        };

        for (id, agent, convo_id, root, folders, account) in sessions {
            let full_command = parse_agent_command(&agent)
                .map(|p| p.command)
                .unwrap_or_default();
            let Some(provider) = crate::providers::provider(basename(&full_command)) else {
                continue;
            };
            let config_dir = provider_config_dir(&account, provider);
            let (cwd, _) = session_dirs(&root, &folders);
            let Some(path) = provider
                .transcript_path(&config_dir, &cwd, &convo_id)
                .filter(|p| p.exists())
            else {
                continue;
            };
            if let Ok(modified) = std::fs::metadata(&path).and_then(|meta| meta.modified()) {
                self.touched
                    .lock()
                    .unwrap()
                    .entry(id.clone())
                    .or_insert_with(|| unix_seconds(modified));
            }
            if let Some(found) = provider.conversation(&config_dir, &cwd, &convo_id) {
                self.topics
                    .lock()
                    .unwrap()
                    .entry(id.clone())
                    .or_insert_with(|| topic_of(&found.title));
            }
            if let Some(activity) = last_transcript_activity(&path, provider) {
                self.restored_activity.lock().unwrap().insert(id, activity);
            }
        }
    }

    pub fn subscribe_changes(&self) -> broadcast::Receiver<Change> {
        self.change_tx.subscribe()
    }

    /// Subscribes to `(workspace, path)` notifications for directories that changed on disk.
    pub fn subscribe_dir_changes(&self) -> broadcast::Receiver<(String, String)> {
        self.dir_change_tx.subscribe()
    }

    /// Subscribes to session ids whose agent was relaunched, so viewports can re-attach.
    pub fn subscribe_resets(&self) -> broadcast::Receiver<String> {
        self.reset_tx.subscribe()
    }

    /// Sets the relay paired devices reach this computer through; their links tell them.
    pub fn set_relay(&self, url: String) {
        self.relay_tx.send_if_modified(|current| {
            let changed = *current != url;
            *current = url;
            changed
        });
    }

    /// The relay paired devices reach this computer through, as it changes.
    pub fn subscribe_relay(&self) -> watch::Receiver<String> {
        self.relay_tx.subscribe()
    }

    /// The Browser tabs, which every viewport shows.
    pub fn browser(&self) -> Arc<BrowserService> {
        self.browser.clone()
    }

    /// The models each agent offers, which every viewport follows.
    pub fn models(&self) -> Arc<ModelsService> {
        self.models.clone()
    }

    /// The accounts' agents being signed in, which every viewport follows.
    pub fn sign_ins(&self) -> Arc<SignIns> {
        self.sign_ins.clone()
    }

    /// Subscribes to terminal-control changes, so each viewport re-derives whether it is in control.
    pub fn subscribe_control(&self) -> broadcast::Receiver<()> {
        self.control_tx.subscribe()
    }

    /// Registers a viewport `(id, display name)`. The first to attach becomes the controller.
    pub fn register_viewer(&self, id: u64, name: String) {
        self.add_viewer(Viewer {
            id,
            name,
            device: None,
        });
    }

    /// Registers a viewport that is one of a paired device's links. A device can reach the daemon
    /// by more than one route (the relay, a direct socket) and moves between them as its network
    /// changes; its links are told apart from other viewports so control can follow the device
    /// (see [`Self::follow_device`]).
    pub fn register_device_viewer(&self, id: u64, name: String, device: &str) {
        let name = self
            .device_names
            .lock()
            .unwrap()
            .get(device)
            .cloned()
            .unwrap_or(name);
        self.add_viewer(Viewer {
            id,
            name,
            device: Some(device.to_string()),
        });
    }

    /// Sets what hands a device's name on to its record (the pairing service, as it starts).
    pub fn set_device_namer(&self, namer: DeviceNamer) {
        *self.device_namer.lock().unwrap() = Some(namer);
    }

    /// A paired device said what it is called: its links are shown under that name (to whoever
    /// sees it drive), and its record takes it, so the device list says it too.
    pub fn name_device(&self, device: &str, name: &str) {
        self.device_names
            .lock()
            .unwrap()
            .insert(device.to_string(), name.to_string());
        for viewer in self.viewers.lock().unwrap().iter_mut() {
            if viewer.device.as_deref() == Some(device) {
                viewer.name = name.to_string();
            }
        }
        let namer = self.device_namer.lock().unwrap().clone();
        if let Some(namer) = namer {
            namer(device, name);
        }
        // Whoever is shown it driving is told its new name.
        self.control_changed();
    }

    fn add_viewer(&self, viewer: Viewer) {
        {
            let mut viewers = self.viewers.lock().unwrap();
            let id = viewer.id;
            viewers.retain(|other| other.id != id);
            viewers.push(viewer);
            let mut controller = self.controller.lock().unwrap();
            if controller.is_none() {
                *controller = Some(id);
            }
        }
        self.control_changed();
    }

    /// A paired device has started talking through this viewport's link. Control moves here if it
    /// is held by another link of the same device (the route it was on a moment ago), or if the
    /// device held it when its last link dropped and nobody has driven or claimed it since: to the
    /// user it is one phone, whichever way it is connected, and neither a change of network nor a
    /// while spent in another app is a reason to lose the session it was driving. Control held by
    /// anything else stays put.
    pub fn follow_device(&self, id: u64) {
        let moved = {
            let viewers = self.viewers.lock().unwrap();
            let mut controller = self.controller.lock().unwrap();
            let mut owed = self.control_owed.lock().unwrap();
            let device = |viewer: u64| {
                viewers
                    .iter()
                    .find(|other| other.id == viewer)
                    .and_then(|other| other.device.as_deref())
            };
            let Some(mine) = device(id) else {
                return;
            };
            let sibling_holds =
                matches!(*controller, Some(holder) if holder != id && device(holder) == Some(mine));
            let is_owed = owed.as_deref() == Some(mine);
            if is_owed {
                *owed = None;
            }
            if (sibling_holds || is_owed) && *controller != Some(id) {
                *controller = Some(id);
                true
            } else {
                false
            }
        };
        if moved {
            self.control_changed();
        }
    }

    /// Unregisters a viewport. If it held control, control passes to another link of the same
    /// device when there is one (the device only changed route), and otherwise to the viewport
    /// that has been attached longest. A device that leaves this way is owed control back.
    pub fn unregister_viewer(&self, id: u64) {
        {
            let mut viewers = self.viewers.lock().unwrap();
            let device = viewers
                .iter()
                .find(|viewer| viewer.id == id)
                .and_then(|viewer| viewer.device.clone());
            viewers.retain(|viewer| viewer.id != id);
            let mut controller = self.controller.lock().unwrap();
            if *controller == Some(id) {
                let sibling = device.as_deref().and_then(|device| {
                    viewers
                        .iter()
                        .rev()
                        .find(|viewer| viewer.device.as_deref() == Some(device))
                });
                if sibling.is_none()
                    && let Some(device) = device
                {
                    *self.control_owed.lock().unwrap() = Some(device);
                }
                *controller = sibling.or(viewers.first()).map(|viewer| viewer.id);
            }
        }
        self.control_changed();
    }

    /// Hands sole terminal control to a viewport (its "Take control" action).
    pub fn take_control(&self, id: u64) {
        *self.controller.lock().unwrap() = Some(id);
        // Someone chose who drives: nothing is owed to whoever drove before.
        *self.control_owed.lock().unwrap() = None;
        self.control_changed();
    }

    /// Whether a viewport currently controls the terminals (drives input / owns the size).
    pub fn is_controller(&self, id: u64) -> bool {
        *self.controller.lock().unwrap() == Some(id)
    }

    /// Whether a viewport may act on the sessions, asked as it does so: typing, sending a message,
    /// answering an approval. Acting is what settles who drives. A viewport that was only standing
    /// in for a device that dropped off keeps control from then on, and the device is owed nothing
    /// when it comes back. Sizing a terminal is not asked through here: a viewport does that by
    /// being on screen, not by anyone's choice.
    pub fn drives(&self, id: u64) -> bool {
        if !self.is_controller(id) {
            return false;
        }
        let was_owed = self.control_owed.lock().unwrap().take().is_some();
        // Someone here acted in its place: the device it stood in for no longer has the person.
        if was_owed {
            self.control_changed();
        }
        true
    }

    /// The controlling viewport's display name (for a viewport that is not itself the controller).
    pub fn controller_name(&self) -> Option<String> {
        let controller = (*self.controller.lock().unwrap())?;
        let viewers = self.viewers.lock().unwrap();
        viewers
            .iter()
            .find(|viewer| viewer.id == controller)
            .map(|viewer| viewer.name.clone())
    }

    /// Sets whether the app window is focused, and whether someone is using this computer at all
    /// (`here`, in any app). While focused, agent-event sounds and banners are suppressed on this
    /// computer; while only here, they fire on it and a phone that is put away is left alone; with
    /// nobody here, the phone is pushed them too. A paired device whose app is open is told either
    /// way.
    pub fn set_focused(&self, focused: bool, here: bool) {
        self.presence.focused.store(focused, Ordering::Relaxed);
        self.presence.here.store(here, Ordering::Relaxed);
    }

    /// Who drives changed: viewports re-derive whether they are in control, and banners follow the
    /// person to a device that drives, or that did when its app went away (it is owed control
    /// back, so it is still where the person is).
    fn control_changed(&self) {
        let on_device = {
            let viewers = self.viewers.lock().unwrap();
            let controller = *self.controller.lock().unwrap();
            let drives = viewers
                .iter()
                .any(|viewer| Some(viewer.id) == controller && viewer.device.is_some());
            drives || self.control_owed.lock().unwrap().is_some()
        };
        self.presence.on_device.store(on_device, Ordering::Relaxed);
        let _ = self.control_tx.send(());
    }

    /// Subscribes a viewer that shows notification banners itself. The Electron shell: while it is
    /// subscribed, the daemon routes this computer's banners to it as `Notify` messages instead of
    /// firing them via the OS. A paired device (`device`): it gets every banner, whether or not
    /// someone is looking at the app on the computer.
    pub fn subscribe_notifications(
        &self,
        device: bool,
    ) -> tokio::sync::broadcast::Receiver<crate::notifications::controller::WireNotification> {
        if device {
            self.notifications.subscribe_devices()
        } else {
            self.notifications.subscribe_wire()
        }
    }

    /// The devices that take pushed banners (see [`crate::notifications::push`]).
    pub fn push(&self) -> Arc<crate::notifications::push::PushService> {
        self.notifications.push()
    }

    /// Records a tab's agent conversation id (from its session-start hook), so a later restore
    /// resumes that conversation. Persists only when it actually changed.
    pub fn set_resume_id(&self, session_id: &str, resume_id: String) {
        let mut changed = false;
        {
            let mut metadata = self.metadata.lock().unwrap();
            for (_, meta) in metadata.iter_mut() {
                if let Some(session) = meta.sessions.iter_mut().find(|s| s.id == session_id) {
                    if session.resume_id.as_deref() != Some(resume_id.as_str()) {
                        session.resume_id = Some(resume_id);
                        changed = true;
                    }
                    break;
                }
            }
        }
        if changed {
            self.persist();
        }
    }

    /// Points a live session's chat view at its agent transcript, so the daemon tails it into
    /// structured chat events. No-op if the session isn't live (yet).
    pub fn set_transcript(&self, session_id: &str, path: std::path::PathBuf) {
        if let Some(session) = self.get(session_id) {
            session.start_transcript(path);
        }
    }

    /// Records an available update and wakes viewports so they can show the banner.
    pub fn set_update(&self, info: UpdateInfo) {
        *self.update.lock().unwrap() = Some(info);
        self.emit_global();
    }

    /// The available update, if the check has found one.
    pub fn update_info(&self) -> Option<UpdateInfo> {
        self.update.lock().unwrap().clone()
    }

    /// Creates a space with a single initial tab (its `agent`), bound to `account`.
    pub fn create_space(&self, input: CreateSpaceInput) -> anyhow::Result<OpenResult> {
        let folders = match input.folders {
            Some(folders) if !folders.is_empty() => folders,
            _ => vec![".".to_string()],
        };
        // Its first tab's agent leads, whichever way they came; each login once.
        let mut accounts = vec![AgentAccount {
            id: input.account,
            agent: input.agent.clone(),
        }];
        for account in input.accounts.unwrap_or_default() {
            if !accounts.contains(&account) {
                accounts.push(account);
            }
        }
        let color = match input.color {
            Some(color) => crate::workspaces::config::normalize_color(&color)?,
            None => None,
        };
        let space = PersistedSpace {
            name: input.name,
            folders,
            root: input.root,
            accounts,
            sessions: vec![SessionSpec {
                account: None,
                id: new_session_id(),
                agent: input.agent,
                title: None,
                resume_id: None,
                mode: SessionMode::Terminal,
                permission_mode: PermissionMode::default(),
                model: None,
                effort: None,
                pinned: None,
            }],
            instructions: None,
            color,
            agent: None,
            account: None,
        };
        self.add_space(space)
    }

    /// Imports `<dir>/soromi.space.json`, opening one tab per configured account binding.
    pub fn open_workspace(&self, dir: &str) -> anyhow::Result<OpenResult> {
        let loaded = load_workspace(dir)?;
        let accounts = loaded.workspace.accounts;
        let mut sessions: Vec<SessionSpec> = accounts
            .iter()
            .map(|a| SessionSpec {
                account: None,
                id: new_session_id(),
                agent: a.agent.clone(),
                title: None,
                resume_id: None,
                mode: SessionMode::Terminal,
                permission_mode: PermissionMode::default(),
                model: None,
                effort: None,
                pinned: None,
            })
            .collect();
        if sessions.is_empty() {
            sessions.push(SessionSpec {
                account: None,
                id: new_session_id(),
                agent: "claude".to_string(),
                title: None,
                resume_id: None,
                mode: SessionMode::Terminal,
                permission_mode: PermissionMode::default(),
                model: None,
                effort: None,
                pinned: None,
            });
        }
        let space = PersistedSpace {
            name: loaded.workspace.name,
            folders: loaded.workspace.folders,
            root: loaded.root,
            accounts,
            sessions,
            instructions: loaded.workspace.instructions,
            color: loaded.workspace.color,
            agent: None,
            account: None,
        };
        self.add_space(space)
    }

    fn add_space(&self, space: PersistedSpace) -> anyhow::Result<OpenResult> {
        if self.has(&space.name) {
            return Ok(OpenResult {
                workspace: space.name,
                warning: None,
            });
        }
        if !Path::new(&space.root).is_dir() {
            anyhow::bail!("folder not found: {}", space.root);
        }
        let name = space.name.clone();
        let warning = self.spawn_space(space);
        self.persist();
        self.emit_change();
        Ok(OpenResult {
            workspace: name,
            warning,
        })
    }

    /// Opens a new tab in a workspace. When `account` is given and the agent has no binding yet,
    /// it is recorded as that agent's account; otherwise the existing binding is used.
    pub fn open_session(
        &self,
        workspace: &str,
        agent: String,
        account: Option<String>,
        mode: SessionMode,
    ) -> anyhow::Result<SessionSummary> {
        let mut session = SessionSpec {
            account: None,
            id: new_session_id(),
            agent: agent.clone(),
            title: None,
            // Fresh tab; its resume_id is captured from the agent's session-start hook.
            resume_id: None,
            mode,
            permission_mode: PermissionMode::default(),
            model: None,
            effort: None,
            pinned: None,
        };
        let (root, folders, accounts, instructions) = {
            let mut metadata = self.metadata.lock().unwrap();
            let (_, meta) = metadata
                .iter_mut()
                .find(|(n, _)| n == workspace)
                .ok_or_else(|| anyhow::anyhow!("workspace not found: {workspace}"))?;
            // The first tab of an agent the workspace does not bind yet binds it; any other runs
            // under the account asked for, one of the workspace's for that agent.
            if !meta.accounts.iter().any(|a| a.agent == agent) {
                if let Some(id) = account {
                    meta.accounts.push(AgentAccount {
                        id,
                        agent: agent.clone(),
                    });
                }
            } else {
                session.account = pin_for(&meta.accounts, &agent, account);
            }
            meta.sessions.push(session.clone());
            (
                meta.root.clone(),
                meta.folders.clone(),
                meta.accounts.clone(),
                meta.instructions.clone(),
            )
        };
        self.start_session(
            workspace,
            &root,
            &folders,
            &accounts,
            instructions.as_deref(),
            &session,
        );
        self.persist();
        self.emit_change();
        let account = session_account(&accounts, &session);
        let updated = touch(&self.touched, &session.id);
        Ok(SessionSummary {
            id: session.id,
            account,
            agent,
            status: Status::Idle,
            title: None,
            topic: None,
            subagents: Vec::new(),
            activity: None,
            mode,
            permission_mode: PermissionMode::default(),
            model: None,
            effort: None,
            context_tokens: None,
            queued: Vec::new(),
            queue_paused: false,
            updated: Some(updated),
            pinned: None,
        })
    }

    /// The conversations the workspace's agents kept on disk for it, newest first, each marked with
    /// the tab that shows it, if one does. Every account the workspace binds is looked in (two
    /// that share a login are looked in once). With `query`, only those that mention it, in their
    /// name or in what was said: the files are read, so this is run off the message loop.
    pub fn conversations(&self, workspace: &str, query: Option<&str>) -> Vec<PastConversation> {
        let Some((root, folders, accounts, sessions)) = self.workspace_parts(workspace) else {
            return Vec::new();
        };
        let (cwd, _) = session_dirs(&root, &folders);
        let query = query
            .map(str::trim)
            .filter(|text| !text.is_empty())
            .and_then(|text| {
                regex::bytes::RegexBuilder::new(&regex::escape(text))
                    .case_insensitive(true)
                    .build()
                    .ok()
            });

        let mut looked = std::collections::HashSet::new();
        let mut found = Vec::new();
        for binding in &accounts {
            let Some(provider) = provider_of(&binding.agent) else {
                continue;
            };
            let config_dir = provider_config_dir(&binding.id, provider);
            if !looked.insert((provider.key(), config_dir.clone())) {
                continue;
            }
            for conversation in provider.conversations(&config_dir, &cwd) {
                found.push((conversation, binding, provider));
            }
        }
        found.sort_by_key(|(conversation, ..)| std::cmp::Reverse(conversation.updated));

        let limit = if query.is_some() {
            CONVERSATIONS_FOUND
        } else {
            CONVERSATIONS_LISTED
        };
        found
            .into_iter()
            .filter(|(conversation, _, provider)| match &query {
                None => true,
                Some(query) => {
                    let named = |text: &str| query.is_match(text.as_bytes());
                    named(&conversation.title)
                        || conversation.last_prompt.as_deref().is_some_and(named)
                        || provider.conversation_mentions(&conversation.path, query)
                }
            })
            .take(limit)
            .map(|(conversation, binding, _)| PastConversation {
                session: sessions
                    .iter()
                    .find(|spec| {
                        spec.agent == binding.agent
                            && spec.resume_id.as_deref().unwrap_or(&spec.id) == conversation.id
                    })
                    .map(|spec| spec.id.clone()),
                updated: unix_seconds(conversation.updated),
                id: conversation.id,
                agent: binding.agent.clone(),
                account: binding.id.clone(),
                title: conversation.title,
                last_prompt: conversation.last_prompt,
            })
            .collect()
    }

    /// Opens a tab that carries on an earlier conversation of the workspace's where it stopped:
    /// the agent resumes it, and the tab shows its history and is named after it. A conversation
    /// a tab already shows is that tab.
    pub fn resume_conversation(
        &self,
        workspace: &str,
        conversation: &str,
        agent: String,
        account: String,
        mode: SessionMode,
    ) -> anyhow::Result<SessionSummary> {
        let (root, folders, accounts, sessions) = self
            .workspace_parts(workspace)
            .ok_or_else(|| anyhow::anyhow!("workspace not found: {workspace}"))?;
        if let Some(open) = sessions.iter().find(|spec| {
            spec.agent == agent && spec.resume_id.as_deref().unwrap_or(&spec.id) == conversation
        }) {
            let id = open.id.clone();
            return self
                .session_update(&id)
                .map(|(_, _, summary)| summary)
                .ok_or_else(|| anyhow::anyhow!("session not found: {id}"));
        }
        if !accounts
            .iter()
            .any(|binding| binding.agent == agent && binding.id == account)
        {
            anyhow::bail!("\"{workspace}\" has no {agent} account called \"{account}\"");
        }
        let provider = provider_of(&agent)
            .ok_or_else(|| anyhow::anyhow!("{agent} keeps no conversations to resume"))?;
        let (cwd, _) = session_dirs(&root, &folders);
        let config_dir = provider_config_dir(&account, provider);
        let found = provider
            .conversation(&config_dir, &cwd, conversation)
            .ok_or_else(|| anyhow::anyhow!("that conversation is no longer there"))?;

        let mut spec = SessionSpec {
            account: pin_for(&accounts, &agent, Some(account)),
            id: new_session_id(),
            agent,
            title: Some(truncate_chars(&found.title, RESUMED_TITLE_CHARS)),
            resume_id: Some(found.id),
            mode,
            permission_mode: PermissionMode::default(),
            model: None,
            effort: None,
            pinned: None,
        };
        let instructions = {
            let mut metadata = self.metadata.lock().unwrap();
            let (_, meta) = metadata
                .iter_mut()
                .find(|(name, _)| name == workspace)
                .ok_or_else(|| anyhow::anyhow!("workspace not found: {workspace}"))?;
            meta.sessions.push(spec.clone());
            meta.instructions.clone()
        };
        // Until the tab is opened and the agent says what it does, it reads as what it last did.
        if let Some(activity) = last_transcript_activity(&found.path, provider) {
            self.restored_activity
                .lock()
                .unwrap()
                .insert(spec.id.clone(), activity);
        }
        self.start_session(
            workspace,
            &root,
            &folders,
            &accounts,
            instructions.as_deref(),
            &spec,
        );
        self.persist();
        self.emit_change();
        let id = std::mem::take(&mut spec.id);
        self.session_update(&id)
            .map(|(_, _, summary)| summary)
            .ok_or_else(|| anyhow::anyhow!("session not found: {id}"))
    }

    /// A workspace's folders, account bindings and tabs, as they stand.
    #[allow(clippy::type_complexity)]
    fn workspace_parts(
        &self,
        workspace: &str,
    ) -> Option<(String, Vec<String>, Vec<AgentAccount>, Vec<SessionSpec>)> {
        let metadata = self.metadata.lock().unwrap();
        let (_, meta) = metadata.iter().find(|(name, _)| name == workspace)?;
        Some((
            meta.root.clone(),
            meta.folders.clone(),
            meta.accounts.clone(),
            meta.sessions.clone(),
        ))
    }

    /// Switches a tab between the terminal and headless chat, keeping the same conversation. Flips the
    /// spec's mode, tears down the current backend, and starts it again in the new mode - which
    /// resumes the pinned conversation id (`--resume <id>`), so no history is lost.
    pub fn switch_mode(&self, session_id: &str, mode: SessionMode) {
        let ctx = {
            let mut metadata = self.metadata.lock().unwrap();
            let mut found = None;
            for (name, meta) in metadata.iter_mut() {
                if let Some(spec) = meta.sessions.iter_mut().find(|s| s.id == session_id) {
                    if spec.mode == mode {
                        return; // already in this mode
                    }
                    spec.mode = mode;
                    found = Some((
                        name.clone(),
                        spec.clone(),
                        meta.root.clone(),
                        meta.folders.clone(),
                        meta.accounts.clone(),
                        meta.instructions.clone(),
                    ));
                    break;
                }
            }
            found
        };
        let Some((workspace, spec, root, folders, accounts, instructions)) = ctx else {
            return;
        };
        // Tear down the current backend, then restart in the new mode (resumes the same conversation).
        self.manager.dispose(session_id);
        // A terminal takes no chat turns: what was queued for the chat has nowhere to go.
        if mode == SessionMode::Terminal {
            self.queues.lock().unwrap().forget(session_id);
        }
        self.start_session(
            &workspace,
            &root,
            &folders,
            &accounts,
            instructions.as_deref(),
            &spec,
        );
        // Viewports following it follow the backend that was torn down: they attach again, to the
        // new one, or a chat they had open before stays empty and deaf to its history.
        let _ = self.reset_tx.send(session_id.to_string());
        self.persist();
        self.emit_change();
    }

    /// Switches a tab to a different agent (e.g. Claude -> Codex) or account. Rebinds the tab's
    /// `agent`, records the account binding for that agent if the workspace lacks one, and restarts
    /// the backend under the new agent. Providers don't share a transcript, so under another agent
    /// the conversation starts fresh: the pinned resume id and the provider-specific model/effort
    /// are cleared. Under another account of the same agent the conversation is taken along where
    /// the provider can (`Provider::carry_conversation`), so a tab that ran out of one account's
    /// limit carries on under the next; where it can't, it starts fresh there.
    pub fn set_session_agent(&self, session_id: &str, agent: String, account: Option<String>) {
        self.switch_session(session_id, agent, account, false)
    }

    /// `set_session_agent`, with `replace` for a conversation handed over on purpose: the copy at
    /// the other account is replaced even if it went on by itself there.
    fn switch_session(
        &self,
        session_id: &str,
        agent: String,
        account: Option<String>,
        replace: bool,
    ) {
        // The accounts a conversation moves between, when it stays with its agent.
        let mut carry = None;
        let ctx = {
            let mut metadata = self.metadata.lock().unwrap();
            let mut found = None;
            for (name, meta) in metadata.iter_mut() {
                let Some(spec) = meta.sessions.iter_mut().find(|s| s.id == session_id) else {
                    continue;
                };
                if spec.agent == agent {
                    // The same agent under another of the workspace's accounts for it, keeping
                    // its model. Each account keeps its own conversations: this one is copied
                    // over below, once the agent has stopped writing to it.
                    let current = session_account(&meta.accounts, spec);
                    let Some(next) = account.clone().filter(|id| *id != current) else {
                        return; // already this agent, under this account
                    };
                    spec.account = pin_for(&meta.accounts, &agent, Some(next.clone()));
                    carry = Some((current, next));
                } else {
                    spec.agent = agent.clone();
                    // A different provider can't resume this conversation, and its model/effort
                    // aliases differ - start clean rather than carry over an invalid combination.
                    spec.resume_id = None;
                    spec.model = None;
                    spec.effort = None;
                    // Record the account binding for the new agent, so `start_session` (and later
                    // tabs) resolve it - exactly as `open_session` binds an agent the first time
                    // it's used. Bound already, the tab runs under the account asked for.
                    if !meta.accounts.iter().any(|a| a.agent == agent) {
                        if let Some(id) = account.clone() {
                            meta.accounts.push(AgentAccount {
                                id,
                                agent: agent.clone(),
                            });
                        }
                        spec.account = None;
                    } else {
                        spec.account = pin_for(&meta.accounts, &agent, account.clone());
                    }
                }
                found = Some((
                    name.clone(),
                    spec.clone(),
                    meta.root.clone(),
                    meta.folders.clone(),
                    meta.accounts.clone(),
                    meta.instructions.clone(),
                ));
                break;
            }
            found
        };
        let Some((workspace, mut spec, root, folders, accounts, instructions)) = ctx else {
            return;
        };
        self.manager.dispose(session_id);
        if let Some((from, to)) = carry
            && !carry_conversation(&spec, &root, &folders, &from, &to, replace)
        {
            // Nothing to take along, or the agent can't: a new conversation, as under another
            // agent, rather than one with the old id that isn't there.
            spec.resume_id = None;
            let mut metadata = self.metadata.lock().unwrap();
            if let Some(stored) = metadata
                .iter_mut()
                .flat_map(|(_, meta)| meta.sessions.iter_mut())
                .find(|s| s.id == session_id)
            {
                stored.resume_id = None;
            }
        }
        self.start_session(
            &workspace,
            &root,
            &folders,
            &accounts,
            instructions.as_deref(),
            &spec,
        );
        // Tell viewports following it: what they hold is the old agent's conversation.
        let _ = self.reset_tx.send(session_id.to_string());
        self.persist();
        self.emit_change();
    }

    /// Hands a chat's conversation over to `account`, another of its workspace's accounts for the
    /// same agent: the conversation is copied there, replacing any copy it has, and goes on there.
    /// Without `keep` the chat itself moves (as `set_session_agent`, forced); with it the chat
    /// stays and the copy opens as a chat of its own, the same one when handed over again. Says why
    /// when it can't: nothing said yet, not a chat, not one of the workspace's accounts.
    pub fn hand_over_session(
        &self,
        session_id: &str,
        account: String,
        keep: bool,
    ) -> anyhow::Result<Option<(String, SessionSummary)>> {
        let (workspace, spec, root, folders, accounts, instructions, current) = {
            let metadata = self.metadata.lock().unwrap();
            metadata
                .iter()
                .find_map(|(name, meta)| {
                    let spec = meta.sessions.iter().find(|s| s.id == session_id)?;
                    Some((
                        name.clone(),
                        spec.clone(),
                        meta.root.clone(),
                        meta.folders.clone(),
                        meta.accounts.clone(),
                        meta.instructions.clone(),
                        session_account(&meta.accounts, spec),
                    ))
                })
                .ok_or_else(|| anyhow::anyhow!("That session is gone."))?
        };
        if spec.mode != SessionMode::Chat {
            anyhow::bail!("Only a chat can be handed over.");
        }
        if account == current {
            anyhow::bail!("This conversation is already under \"{account}\".");
        }
        if !accounts
            .iter()
            .any(|a| a.agent == spec.agent && a.id == account)
        {
            anyhow::bail!(
                "\"{account}\" is not one of this workspace's accounts for {}.",
                spec.agent
            );
        }
        let Some(id) = spec.resume_id.clone() else {
            anyhow::bail!("Nothing to hand over yet: this conversation has not started.");
        };
        if !keep {
            self.switch_session(session_id, spec.agent.clone(), Some(account), true);
            return Ok(None);
        }

        // The copy first, so nothing is made for a conversation that cannot be copied.
        if !carry_conversation(&spec, &root, &folders, &current, &account, true) {
            anyhow::bail!(
                "Couldn't copy the conversation into \"{account}\": the agent has not saved it yet."
            );
        }
        // Its own chat under the other account: the one made the last time, or a new one.
        let copy = {
            let mut metadata = self.metadata.lock().unwrap();
            let (_, meta) = metadata
                .iter_mut()
                .find(|(n, _)| *n == workspace)
                .ok_or_else(|| anyhow::anyhow!("That workspace is gone."))?;
            let existing = meta
                .sessions
                .iter()
                .find(|s| {
                    s.id != session_id
                        && s.agent == spec.agent
                        && s.resume_id.as_deref() == Some(id.as_str())
                        && session_account(&meta.accounts, s) == account
                })
                .cloned();
            match existing {
                Some(found) => found,
                None => {
                    let fresh = SessionSpec {
                        account: pin_for(&meta.accounts, &spec.agent, Some(account.clone())),
                        id: new_session_id(),
                        agent: spec.agent.clone(),
                        title: spec.title.clone(),
                        resume_id: Some(id.clone()),
                        mode: SessionMode::Chat,
                        permission_mode: spec.permission_mode,
                        model: spec.model.clone(),
                        effort: spec.effort.clone(),
                        pinned: None,
                    };
                    meta.sessions.push(fresh.clone());
                    fresh
                }
            }
        };
        // Started afresh on the replaced copy, whether it was running or not.
        self.manager.dispose(&copy.id);
        self.start_session(
            &workspace,
            &root,
            &folders,
            &accounts,
            instructions.as_deref(),
            &copy,
        );
        let _ = self.reset_tx.send(copy.id.clone());
        self.persist();
        self.emit_change();
        let updated = touch(&self.touched, &copy.id);
        let summary = SessionSummary {
            id: copy.id.clone(),
            account: session_account(&accounts, &copy),
            agent: copy.agent.clone(),
            status: Status::Idle,
            title: copy.title.clone(),
            topic: None,
            subagents: Vec::new(),
            activity: None,
            mode: SessionMode::Chat,
            permission_mode: copy.permission_mode,
            model: copy.model.clone(),
            effort: copy.effort.clone(),
            context_tokens: None,
            queued: Vec::new(),
            queue_paused: false,
            updated: Some(updated),
            pinned: copy.pinned,
        };
        Ok(Some((workspace, summary)))
    }

    /// Sets a chat tab's permission mode (the composer dropdown): persists it for the next launch and,
    /// if the headless session is running, applies it live over the control channel.
    pub fn set_permission_mode(&self, session_id: &str, mode: PermissionMode) {
        {
            let mut metadata = self.metadata.lock().unwrap();
            let Some(spec) = metadata
                .iter_mut()
                .flat_map(|(_, meta)| meta.sessions.iter_mut())
                .find(|s| s.id == session_id)
            else {
                return;
            };
            if spec.permission_mode == mode {
                return;
            }
            spec.permission_mode = mode;
        }
        if let Some(chat) = self.manager.get_chat(session_id) {
            tokio::spawn(async move { chat.set_permission_mode(mode).await });
        }
        self.persist();
        self.emit_change();
    }

    /// Sets a chat tab's model + reasoning effort (the composer's model dropdown): persists it for the
    /// next launch and, if the headless session is running, applies it live (`/model` / `/effort`).
    pub fn set_model(&self, session_id: &str, model: Option<String>, effort: Option<String>) {
        {
            let mut metadata = self.metadata.lock().unwrap();
            let Some(spec) = metadata
                .iter_mut()
                .flat_map(|(_, meta)| meta.sessions.iter_mut())
                .find(|s| s.id == session_id)
            else {
                return;
            };
            if spec.model == model && spec.effort == effort {
                return;
            }
            spec.model = model.clone();
            spec.effort = effort.clone();
        }
        if let Some(chat) = self.manager.get_chat(session_id) {
            tokio::spawn(async move {
                chat.set_model(model.as_deref(), effort.as_deref()).await;
            });
        }
        self.persist();
        self.emit_change();
    }

    /// Runs a bare slash command in a chat session (`/compact`, `/clear`, …) — the composer's context
    /// controls. Sent to the agent as a command, not recorded as a user message.
    pub fn run_chat_command(&self, session_id: &str, command: String) {
        if let Some(chat) = self.manager.get_chat(session_id) {
            tokio::spawn(async move { chat.run_command(&command).await });
        }
    }

    /// Renames a tab. An empty title clears the custom name (back to the account label).
    pub fn rename_session(&self, session_id: &str, title: String) {
        let title = if title.trim().is_empty() {
            None
        } else {
            Some(title)
        };
        let mut changed = false;
        {
            let mut metadata = self.metadata.lock().unwrap();
            for (_, meta) in metadata.iter_mut() {
                if let Some(session) = meta.sessions.iter_mut().find(|s| s.id == session_id) {
                    session.title = title;
                    changed = true;
                    break;
                }
            }
        }
        if changed {
            self.persist();
            self.emit_change();
        }
    }

    /// Pins a tab to the top of its workspace's list, or unpins it. Pinning one already pinned
    /// keeps its place.
    pub fn pin_session(&self, session_id: &str, pinned: bool) {
        let mut changed = false;
        {
            let mut metadata = self.metadata.lock().unwrap();
            for (_, meta) in metadata.iter_mut() {
                if let Some(session) = meta.sessions.iter_mut().find(|s| s.id == session_id) {
                    let at = match (pinned, session.pinned) {
                        (true, Some(at)) => Some(at),
                        (true, None) => Some(crate::sessions::session::now_secs()),
                        (false, _) => None,
                    };
                    changed = at != session.pinned;
                    session.pinned = at;
                    break;
                }
            }
        }
        if changed {
            self.persist();
            self.emit_change();
        }
    }

    /// Closes a tab (by session id) and disposes its PTY. A shell's id closes the shell, for every
    /// viewport.
    /// A prompt was sent to a chat session. The first one says what a fresh conversation is about,
    /// so a tab with no title of its own is called that rather than by its account. A slash
    /// command (`/compact`) says nothing of the kind.
    pub fn note_prompt(&self, session_id: &str, text: &str) {
        let text = text.trim();
        if text.is_empty() || text.starts_with('/') {
            return;
        }
        let added = {
            let mut topics = self.topics.lock().unwrap();
            if topics.contains_key(session_id) {
                false
            } else {
                topics.insert(session_id.to_string(), topic_of(text));
                true
            }
        };
        if added {
            self.emit_change();
        }
    }

    pub fn close_session(&self, session_id: &str) {
        self.manager.dispose(session_id);
        self.queues.lock().unwrap().forget(session_id);
        self.topics.lock().unwrap().remove(session_id);
        self.shells
            .lock()
            .unwrap()
            .retain(|(_, shell)| shell.id != session_id);
        {
            let mut metadata = self.metadata.lock().unwrap();
            for (_, meta) in metadata.iter_mut() {
                meta.sessions.retain(|s| s.id != session_id);
            }
        }
        self.persist();
        self.emit_change();
    }

    pub fn remove_space(&self, name: &str) {
        if !self.has(name) {
            return;
        }
        let ids: Vec<String> = {
            let metadata = self.metadata.lock().unwrap();
            metadata
                .iter()
                .find(|(n, _)| n == name)
                .map(|(_, meta)| meta.sessions.iter().map(|s| s.id.clone()).collect())
                .unwrap_or_default()
        };
        for id in ids {
            self.manager.dispose(&id);
            self.queues.lock().unwrap().forget(&id);
        }
        // Its Browser tabs go with it.
        let browser = self.browser.clone();
        let gone = name.to_string();
        if let Ok(runtime) = tokio::runtime::Handle::try_current() {
            runtime.spawn(async move { browser.remove_workspace(&gone).await });
        }
        // Its shells go with it.
        self.shells.lock().unwrap().retain(|(workspace, shell)| {
            let keep = workspace != name;
            if !keep {
                self.manager.dispose(&shell.id);
            }
            keep
        });
        self.metadata.lock().unwrap().retain(|(n, _)| n != name);
        self.watcher.unwatch_workspace(name);
        self.persist();
        self.emit_change();
    }

    /// Reorders the spaces to match `order` (workspace names, top to bottom). Names not in `order`
    /// keep their relative position at the end, so a stale/partial list never drops a workspace.
    pub fn reorder_spaces(&self, order: &[String]) {
        {
            let mut metadata = self.metadata.lock().unwrap();
            let rank: std::collections::HashMap<&str, usize> = order
                .iter()
                .enumerate()
                .map(|(i, name)| (name.as_str(), i))
                .collect();
            // A stable sort by rank (unlisted names get `len`, so they trail in their current order).
            metadata.sort_by_key(|(name, _)| *rank.get(name.as_str()).unwrap_or(&order.len()));
        }
        self.persist();
        self.emit_change();
    }

    /// Returns a live PTY terminal session by its id.
    pub fn get(&self, id: &str) -> Option<Arc<Session>> {
        self.manager.get(id)
    }

    /// Returns a live headless chat session by its id.
    pub fn get_chat(&self, id: &str) -> Option<Arc<ChatSession>> {
        self.manager.get_chat(id)
    }

    pub fn names(&self) -> Vec<String> {
        self.manager.names()
    }

    pub fn summaries(&self) -> Vec<WorkspaceSummary> {
        let metadata = self.metadata.lock().unwrap();
        metadata
            .iter()
            .map(|(name, meta)| {
                let sessions: Vec<SessionSummary> = meta
                    .sessions
                    .iter()
                    .map(|session| self.session_summary(meta, session))
                    .collect();
                WorkspaceSummary {
                    name: name.clone(),
                    status: aggregate_status(&sessions),
                    root: meta.root.clone(),
                    folders: meta.folders.clone(),
                    accounts: meta.accounts.clone(),
                    sessions,
                    shells: self.shells_of(name),
                    browser_tabs: self.browser.tabs_of(name),
                    muted: self.notifications.is_muted(name),
                    instructions: meta.instructions.clone(),
                    color: meta.color.clone(),
                }
            })
            .collect()
    }

    /// One session's current summary with its workspace's name and aggregate status — what a
    /// viewport needs when only that session changed. `None` if the session no longer exists.
    pub fn session_update(&self, session_id: &str) -> Option<(String, Status, SessionSummary)> {
        let metadata = self.metadata.lock().unwrap();
        let (name, meta) = metadata
            .iter()
            .find(|(_, meta)| meta.sessions.iter().any(|s| s.id == session_id))?;
        let sessions: Vec<SessionSummary> = meta
            .sessions
            .iter()
            .map(|session| self.session_summary(meta, session))
            .collect();
        let status = aggregate_status(&sessions);
        let summary = sessions.into_iter().find(|s| s.id == session_id)?;
        Some((name.clone(), status, summary))
    }

    /// Builds a session's summary from its saved spec plus whatever its live backend reports.
    fn session_summary(&self, meta: &WorkspaceMeta, session: &SessionSpec) -> SessionSummary {
        let live = self.manager.get(&session.id);
        let live_chat = self.manager.get_chat(&session.id);
        let (queued, queue_paused) = self.queues.lock().unwrap().summary(&session.id);
        SessionSummary {
            id: session.id.clone(),
            agent: session.agent.clone(),
            account: session_account(&meta.accounts, session),
            status: live
                .as_ref()
                .map(|s| s.status())
                .or_else(|| live_chat.as_ref().map(|s| s.status()))
                .unwrap_or(Status::Idle),
            title: session.title.clone(),
            topic: self.topics.lock().unwrap().get(&session.id).cloned(),
            subagents: live
                .as_ref()
                .map(|s| s.subagents())
                .or_else(|| live_chat.as_ref().map(|s| s.subagents()))
                .unwrap_or_default(),
            // Live activity wins; otherwise a restored tab shows its last transcript activity so it
            // doesn't read as "New session".
            activity: live.as_ref().and_then(|s| s.activity()).or_else(|| {
                self.restored_activity
                    .lock()
                    .unwrap()
                    .get(&session.id)
                    .cloned()
            }),
            mode: session.mode,
            permission_mode: session.permission_mode,
            model: session.model.clone(),
            effort: session.effort.clone(),
            context_tokens: live_chat.as_ref().and_then(|s| s.context_tokens()),
            queued,
            queue_paused,
            updated: self.touched.lock().unwrap().get(&session.id).copied(),
            pinned: session.pinned,
        }
    }

    pub fn list_dir(&self, workspace: &str, path: &str) -> Vec<DirEntry> {
        // Copy what listing needs, then drop the lock before disk reads.
        let Some((root, folders)) = self.listing_roots(workspace) else {
            return Vec::new();
        };
        list_directory(Path::new(&root), &folders, path)
    }

    /// Watches the directory a listing reads for a viewport that listed it, so a change to it
    /// re-lists live. The watch lasts until the viewport leaves ([`Self::unwatch_dirs`]).
    pub fn watch_dir(&self, viewer: u64, workspace: &str, path: &str) {
        let Some((root, folders)) = self.listing_roots(workspace) else {
            return;
        };
        if let Some(dir) = listing_dir(&root, &folders, path) {
            self.watcher.watch(viewer, workspace, path, &dir);
        }
    }

    /// A viewport left: the directories only it had listed are no longer watched.
    pub fn unwatch_dirs(&self, viewer: u64) {
        self.watcher.release_viewer(viewer);
    }

    /// A workspace's root and folders, copied out from under the lock.
    fn listing_roots(&self, workspace: &str) -> Option<(String, Vec<String>)> {
        let metadata = self.metadata.lock().unwrap();
        metadata
            .iter()
            .find(|(name, _)| name == workspace)
            .map(|(_, meta)| (meta.root.clone(), meta.folders.clone()))
    }

    pub fn read_file(&self, workspace: &str, path: &str, image_limit: u64) -> FileRead {
        // Copy the root, then drop the lock before the disk read.
        let root = {
            let metadata = self.metadata.lock().unwrap();
            metadata
                .iter()
                .find(|(name, _)| name == workspace)
                .map(|(_, meta)| meta.root.clone())
        };
        match root {
            Some(root) => read_file_within(Path::new(&root), path, image_limit),
            None => FileRead {
                content: String::new(),
                truncated: false,
                binary: false,
                image: None,
            },
        }
    }

    /// Saves an edited file back to disk (the file editor), guarding against path escapes.
    pub fn write_file(&self, workspace: &str, path: &str, content: &str) -> anyhow::Result<()> {
        let root = {
            let metadata = self.metadata.lock().unwrap();
            metadata
                .iter()
                .find(|(name, _)| name == workspace)
                .map(|(_, meta)| meta.root.clone())
        };
        let Some(root) = root else {
            anyhow::bail!("workspace not found: {workspace}");
        };
        write_file_within(Path::new(&root), path, content)?;
        Ok(())
    }

    /// Moves a file or folder of a workspace to the Trash (the tree's "Move to Trash").
    pub fn trash_path(&self, workspace: &str, path: &str) -> anyhow::Result<()> {
        let found = {
            let metadata = self.metadata.lock().unwrap();
            metadata
                .iter()
                .find(|(name, _)| name == workspace)
                .map(|(_, meta)| (meta.root.clone(), meta.folders.clone()))
        };
        let Some((root, folders)) = found else {
            anyhow::bail!("workspace not found: {workspace}");
        };
        crate::files::reader::trash_within(Path::new(&root), path, &folders)?;
        Ok(())
    }

    /// The git working-tree status for a workspace (read-only source-control view). Falls back to an
    /// empty non-repo status when the workspace is unknown.
    pub fn git_status(&self, workspace: &str, folder: &str) -> soromi_protocol::GitStatusInfo {
        match self.workspace_dir(workspace, folder) {
            Some(dir) => crate::files::git::status(&dir),
            None => soromi_protocol::GitStatusInfo {
                is_repo: false,
                branch: None,
                ahead: 0,
                behind: 0,
                changes: Vec::new(),
            },
        }
    }

    /// The unified diff for one changed file. Returns `(patch, truncated)`; empty for an unknown
    /// workspace.
    pub fn git_diff(
        &self,
        workspace: &str,
        folder: &str,
        path: &str,
        staged: bool,
    ) -> (String, bool) {
        match self.workspace_dir(workspace, folder) {
            Some(dir) => crate::files::git::diff(&dir, path, staged),
            None => (String::new(), false),
        }
    }

    /// The folders of a workspace that are git repositories, relative to its root ("" = the root
    /// itself), the root first. A workspace is often a folder of several repositories, where the
    /// root has no status of its own: these are what a viewport offers to look at instead.
    /// The pull requests of the repository at `folder` that concern the person (see
    /// [`crate::files::github`]). Goes to the network: call it off the message loop.
    pub fn pull_requests(
        &self,
        workspace: &str,
        folder: &str,
        fresh: bool,
    ) -> Result<crate::files::github::PullRequests, String> {
        let dir = self
            .workspace_dir(workspace, folder)
            .ok_or_else(|| "That workspace or folder is gone.".to_string())?;
        crate::files::github::list(&dir, fresh)
    }

    /// One pull request of the repository at `folder` in full. Goes to the network, as above.
    pub fn pull_request(
        &self,
        workspace: &str,
        folder: &str,
        number: u32,
    ) -> Result<soromi_protocol::PullRequestDetail, String> {
        let dir = self
            .workspace_dir(workspace, folder)
            .ok_or_else(|| "That workspace or folder is gone.".to_string())?;
        crate::files::github::detail(&dir, number)
    }

    pub fn git_repos(&self, workspace: &str) -> Vec<String> {
        let found = {
            let metadata = self.metadata.lock().unwrap();
            metadata
                .iter()
                .find(|(name, _)| name == workspace)
                .map(|(_, meta)| (meta.root.clone(), meta.folders.clone()))
        };
        match found {
            Some((root, folders)) => crate::files::git::repos(Path::new(&root), &folders),
            None => Vec::new(),
        }
    }

    /// The directory a workspace-relative `folder` names ("" or "." = the root), or `None` for an
    /// unknown workspace or a folder that would lead out of it.
    fn workspace_dir(&self, workspace: &str, folder: &str) -> Option<std::path::PathBuf> {
        let root = self.workspace_root(workspace)?;
        crate::files::git::inside(Path::new(&root), folder)
    }

    /// Spawns an ad-hoc shell PTY for a workspace, rooted at `folder` (relative to the workspace root;
    /// "" or "." = the root), and adds it to the workspace's shells, which every viewport shows. Not
    /// persisted and not a workspace tab — a bare user shell keyed by `shell_id` in the session
    /// manager, so Attach/Input/Resize/Output/CloseSession all reuse it by id. The command is
    /// `$SHELL` with an unknown provider, so `Session::spawn` runs a raw terminal. A shell already
    /// open is left as it is. `opened_by` is the paired device that asked, if one did.
    pub fn open_shell(
        self: &Arc<Self>,
        workspace: &str,
        shell_id: &str,
        folder: &str,
        opened_by: Option<String>,
    ) -> anyhow::Result<()> {
        if self.shell(shell_id).is_some() {
            return Ok(());
        }
        let root = self
            .workspace_root(workspace)
            .ok_or_else(|| anyhow::anyhow!("workspace not found: {workspace}"))?;
        let cwd = if folder.is_empty() || folder == "." {
            root.clone()
        } else {
            Path::new(&root).join(folder).to_string_lossy().into_owned()
        };
        // A login+interactive shell, so it sources the user's rc files and prints a prompt. Fall back
        // to a common shell when $SHELL is absent (a GUI-launched daemon may have a minimal env).
        let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/zsh".into());
        let options = SessionOptions {
            agent: "shell".into(),
            command: shell,
            args: vec!["-l".into(), "-i".into()],
            cwd,
            env: None,
            cols: 80,
            rows: 24,
        };
        let session = self.manager.ensure(shell_id, options)?;

        {
            let mut shells = self.shells.lock().unwrap();
            let peers: Vec<&str> = shells
                .iter()
                .filter(|(name, _)| name == workspace)
                .map(|(_, shell)| shell.title.as_str())
                .collect();
            let title = shell_title(folder, &peers);
            shells.push((
                workspace.to_string(),
                ShellSummary {
                    id: shell_id.to_string(),
                    folder: folder.to_string(),
                    title,
                    opened_by,
                },
            ));
        }
        self.forget_shell_when_it_ends(shell_id, session.subscribe_ended());
        self.emit_change();
        Ok(())
    }

    /// Renames a shell for every viewport. An empty title, or a shell that is gone, changes nothing.
    pub fn rename_shell(&self, shell_id: &str, title: &str) {
        let title = title.trim();
        if title.is_empty() {
            return;
        }
        let renamed = {
            let mut shells = self.shells.lock().unwrap();
            match shells.iter_mut().find(|(_, shell)| shell.id == shell_id) {
                Some((_, shell)) => {
                    shell.title = title.to_string();
                    true
                }
                None => false,
            }
        };
        if renamed {
            self.emit_change();
        }
    }

    /// A shell, by its id.
    pub fn shell(&self, shell_id: &str) -> Option<ShellSummary> {
        self.shells
            .lock()
            .unwrap()
            .iter()
            .find(|(_, shell)| shell.id == shell_id)
            .map(|(_, shell)| shell.clone())
    }

    /// A workspace's open shells, oldest first.
    fn shells_of(&self, workspace: &str) -> Vec<ShellSummary> {
        self.shells
            .lock()
            .unwrap()
            .iter()
            .filter(|(name, _)| name == workspace)
            .map(|(_, shell)| shell.clone())
            .collect()
    }

    /// A shell that exits (`exit`, or its program ending) closes for everyone, as if it had been
    /// closed: no viewport is left showing a terminal that cannot be typed into.
    fn forget_shell_when_it_ends(
        self: &Arc<Self>,
        shell_id: &str,
        mut ended: watch::Receiver<bool>,
    ) {
        let Ok(runtime) = tokio::runtime::Handle::try_current() else {
            return;
        };
        let service = Arc::downgrade(self);
        let shell_id = shell_id.to_string();
        runtime.spawn(async move {
            while !*ended.borrow_and_update() {
                if ended.changed().await.is_err() {
                    break;
                }
            }
            let Some(service) = service.upgrade() else {
                return;
            };
            // Closed on purpose already, it is not in the list any more.
            if service.shell(&shell_id).is_some() {
                service.close_shell(&shell_id);
            }
        });
    }

    /// Takes a shell out of the list and stops its PTY.
    fn close_shell(&self, shell_id: &str) {
        self.manager.dispose(shell_id);
        self.shells
            .lock()
            .unwrap()
            .retain(|(_, shell)| shell.id != shell_id);
        self.emit_change();
    }

    /// The on-disk root of a workspace, if it exists.
    fn workspace_root(&self, workspace: &str) -> Option<String> {
        let metadata = self.metadata.lock().unwrap();
        metadata
            .iter()
            .find(|(name, _)| name == workspace)
            .map(|(_, meta)| meta.root.clone())
    }

    /// Lists the slash commands and skills available to a session's agent (Claude only for now).
    pub fn list_skills(&self, session_id: &str) -> Vec<soromi_protocol::Skill> {
        match self.skill_places(session_id) {
            Some((provider, dir, project_roots)) => {
                crate::skills::skills_for(provider, &dir, &project_roots)
            }
            None => Vec::new(),
        }
    }

    /// Moves one of a session's commands or skills to the computer's Trash, where it can be
    /// restored from: a command's file, a skill's folder (a link to one goes, not what it links
    /// to). Every session that had it, in the project or under the account, loses it.
    pub fn trash_skill(
        &self,
        session_id: &str,
        skill: (
            &str,
            soromi_protocol::SkillKind,
            soromi_protocol::SkillScope,
        ),
    ) -> anyhow::Result<()> {
        let (provider, dir, project_roots) = self
            .skill_places(session_id)
            .ok_or_else(|| anyhow::anyhow!("that session is gone"))?;
        let path = crate::skills::location(provider, &dir, &project_roots, skill)
            .ok_or_else(|| anyhow::anyhow!("it isn't there any more"))?;
        crate::files::reader::trash(&path)?;
        Ok(())
    }

    /// Where a session's agent keeps commands and skills: its provider, its account's config dir,
    /// and the folders the session runs at.
    fn skill_places(
        &self,
        session_id: &str,
    ) -> Option<(
        &'static dyn crate::providers::Provider,
        PathBuf,
        Vec<PathBuf>,
    )> {
        let resolved = {
            let metadata = self.metadata.lock().unwrap();
            metadata.iter().find_map(|(_, meta)| {
                meta.sessions.iter().find(|s| s.id == session_id).map(|s| {
                    (
                        s.agent.clone(),
                        session_account(&meta.accounts, s),
                        meta.root.clone(),
                        meta.folders.clone(),
                    )
                })
            })
        };
        let (agent, account, root, folders) = resolved?;
        let command = basename(agent.split_whitespace().next().unwrap_or(&agent));
        // Project skills live in the folders the session actually runs at (the selected work
        // folders), not just the workspace root.
        let (cwd, extra) = session_dirs(&root, &folders);
        let mut project_roots: Vec<PathBuf> = vec![PathBuf::from(cwd)];
        project_roots.extend(extra.into_iter().map(PathBuf::from));
        let provider = crate::providers::provider(command)?;
        let dir = provider_config_dir(&account, provider);

        Some((provider, dir, project_roots))
    }

    /// Fetches plan usage for each agent active in a workspace, reading OAuth tokens from the
    /// bound accounts' config dirs and calling each provider's usage endpoint. Agents whose account
    /// is signed in but whose login lacks the usage scope get a `note` instead of windows, so the
    /// viewport can prompt a re-login. Agents with no usage endpoint, no login, or a transient error
    /// are omitted. Returns one entry per distinct agent.
    pub async fn request_usage(
        &self,
        workspace: &str,
        force: bool,
    ) -> Vec<soromi_protocol::AgentUsage> {
        let targets = {
            let metadata = self.metadata.lock().unwrap();
            let Some((_, meta)) = metadata.iter().find(|(name, _)| name == workspace) else {
                return Vec::new();
            };

            let mut seen: Vec<(&'static dyn crate::providers::Provider, PathBuf)> = Vec::new();
            for session in &meta.sessions {
                let command = basename(
                    session
                        .agent
                        .split_whitespace()
                        .next()
                        .unwrap_or(&session.agent),
                );
                let Some(provider) = crate::providers::provider(command) else {
                    continue;
                };
                if seen.iter().any(|(p, _)| p.key() == provider.key()) {
                    continue;
                }
                let account = session_account(&meta.accounts, session);
                seen.push((provider, provider_config_dir(&account, provider)));
            }

            seen
        };

        let client = http_client();
        let fetches = targets
            .iter()
            .map(|(provider, dir)| self.usage_of(*provider, dir, force, &client));
        futures_util::future::join_all(fetches)
            .await
            .into_iter()
            .flatten()
            .collect()
    }

    /// One login's plan usage, from the cache while it holds (unless `force`d), else read.
    async fn usage_of(
        &self,
        provider: &'static dyn crate::providers::Provider,
        dir: &Path,
        force: bool,
        client: &reqwest::Client,
    ) -> Option<soromi_protocol::AgentUsage> {
        use crate::providers::usage::UsageOutcome;

        let key = format!("{}:{}", provider.key(), dir.to_string_lossy());
        if !force
            && let Some((expiry, entry)) = self.usage_cache.lock().unwrap().get(&key)
            && *expiry > Instant::now()
        {
            return entry.clone();
        }
        let (entry, ttl) = match crate::providers::usage::fetch(provider, dir, client).await {
            UsageOutcome::Usage(usage) => (Some(usage), USAGE_TTL),
            UsageOutcome::Forbidden => (Some(usage_scope_note(provider)), USAGE_TTL),
            UsageOutcome::Temporary => (Some(usage_temporary_note(provider)), USAGE_TTL_TEMPORARY),
            // Signed in to since, it should not take the cache's time to show.
            UsageOutcome::NotSignedIn => (None, USAGE_TTL_TEMPORARY),
        };
        self.usage_cache
            .lock()
            .unwrap()
            .insert(key, (Instant::now() + ttl, entry.clone()));
        entry
    }

    /// The plan usage of each login asked for, or of every one there is when none is: the accounts'
    /// own, and the default account's agents that are signed in. A login shared by accounts is read
    /// once.
    pub async fn login_usage(
        &self,
        asked: &[AgentAccount],
        force: bool,
    ) -> Vec<soromi_protocol::LoginUsage> {
        let mut logins: Vec<AgentAccount> = asked.to_vec();
        if logins.is_empty() {
            let login = |id: &str, agent: &str| AgentAccount {
                id: id.to_string(),
                agent: agent.to_string(),
            };
            for agent in crate::providers::keys() {
                if crate::accounts::provider::is_logged_in(agent, "") {
                    logins.push(login(DEFAULT_ACCOUNT, agent));
                }
            }
            for profile in crate::accounts::store::FileAccountManager.list() {
                for agent in crate::providers::keys() {
                    if profile.providers.contains_key(agent) {
                        logins.push(login(&profile.name, agent));
                    }
                }
            }
        }
        let client = http_client();
        let mut reads: Vec<(&'static dyn crate::providers::Provider, PathBuf)> = Vec::new();
        let mut which: Vec<Option<usize>> = Vec::new();
        for login in &logins {
            let Some(provider) = crate::providers::provider(&login.agent) else {
                which.push(None);
                continue;
            };
            let dir = provider_config_dir(&login.id, provider);
            let at = reads
                .iter()
                .position(|(known, at)| known.key() == provider.key() && *at == dir)
                .unwrap_or_else(|| {
                    reads.push((provider, dir));
                    reads.len() - 1
                });
            which.push(Some(at));
        }
        let usage = futures_util::future::join_all(
            reads
                .iter()
                .map(|(provider, dir)| self.usage_of(*provider, dir, force, &client)),
        )
        .await;
        logins
            .into_iter()
            .zip(which)
            .map(|(login, at)| {
                let usage = at.and_then(|at| usage[at].clone());
                let bound = load_account_profile(&login.id, &accounts_dir())
                    .ok()
                    .and_then(|profile| profile.providers.get(&login.agent)?.config_dir.clone());
                let signed_in = crate::accounts::provider::is_logged_in(
                    &login.agent,
                    bound.as_deref().unwrap_or_default(),
                );
                soromi_protocol::LoginUsage {
                    account: login.id,
                    agent: login.agent,
                    signed_in,
                    usage,
                }
            })
            .collect()
    }

    /// Writes the space's committable config to `<root>/soromi.space.json`. Returns the path.
    pub fn export_space(&self, workspace: &str) -> anyhow::Result<String> {
        let metadata = self.metadata.lock().unwrap();
        let (_, meta) = metadata
            .iter()
            .find(|(name, _)| name == workspace)
            .ok_or_else(|| anyhow::anyhow!("workspace not found: {workspace}"))?;
        let config = Workspace {
            name: workspace.to_string(),
            folders: meta.folders.clone(),
            accounts: meta.accounts.clone(),
            instructions: meta.instructions.clone(),
            color: meta.color.clone(),
        };
        let path = Path::new(&meta.root).join("soromi.space.json");
        let json = serde_json::to_string_pretty(&config)?;
        fs::write(&path, format!("{json}\n"))?;
        Ok(path.to_string_lossy().into_owned())
    }

    pub fn keep_awake_active(&self) -> bool {
        self.keep_awake.is_active()
    }

    pub fn keep_awake_mode(&self) -> KeepAwakeMode {
        self.keep_awake.mode()
    }

    pub fn set_keep_awake_mode(&self, mode: KeepAwakeMode) {
        self.keep_awake.set_mode(mode);
        self.emit_global();
    }

    /// A paired device connected, or the last one has been gone a while: the machine is held awake
    /// for as long as one is there, whatever the keep-awake mode (see `KeepAwakeController`).
    pub fn set_device_connected(&self, connected: bool) {
        if self.keep_awake.set_device(connected) {
            self.emit_global();
        }
    }

    /// Silences a workspace's banners, or lets them through again, and tells every viewport.
    pub fn set_muted(&self, workspace: &str, muted: bool) {
        if self.notifications.is_muted(workspace) == muted {
            return;
        }
        self.notifications.set_muted(workspace, muted);
        self.emit_change();
    }

    pub fn dispose(&self) {
        self.manager.dispose_all();
        self.metadata.lock().unwrap().clear();
    }

    fn has(&self, name: &str) -> bool {
        self.metadata.lock().unwrap().iter().any(|(n, _)| n == name)
    }

    /// Replaces a workspace's account bindings and work folders. Restarts only the sessions whose
    /// resolved account changed (so an unchanged rebind leaves running tabs untouched). Folder
    /// changes are not applied to running tabs: a session's cwd/add-dir is fixed at launch, and
    /// removing a folder should not kill a running agent. New tabs pick up the new folders. Keeps
    /// at least one folder: an empty list falls back to the whole root (`.`).
    // One more than clippy likes: each is one of the settings screen's fields.
    #[allow(clippy::too_many_arguments)]
    pub fn update_space(
        &self,
        name: &str,
        new_name: Option<String>,
        accounts: Vec<AgentAccount>,
        folders: Vec<String>,
        root: Option<String>,
        instructions: Option<String>,
        color: Option<String>,
    ) -> anyhow::Result<OpenResult> {
        // `None` keeps the color; `Some("")` takes it away. Checked before anything is touched.
        let color = color.as_deref().map(normalize_color).transpose()?;
        // Resolve (and validate) a rename up front, so we don't touch anything on a name clash.
        let rename = new_name
            .map(|n| n.trim().to_string())
            .filter(|n| !n.is_empty() && n != name);
        if let Some(target) = &rename {
            let metadata = self.metadata.lock().unwrap();
            if metadata.iter().any(|(n, _)| n == target) {
                anyhow::bail!("a workspace named \"{target}\" already exists");
            }
        }

        let folders = if folders.is_empty() {
            vec![".".to_string()]
        } else {
            folders
        };
        let instructions = instructions.filter(|text| !text.trim().is_empty());
        let (old_root, sessions, old_accounts, old_folders) = {
            let metadata = self.metadata.lock().unwrap();
            let (_, meta) = metadata
                .iter()
                .find(|(n, _)| n == name)
                .ok_or_else(|| anyhow::anyhow!("workspace not found: {name}"))?;
            (
                meta.root.clone(),
                meta.sessions.clone(),
                meta.accounts.clone(),
                meta.folders.clone(),
            )
        };
        let root = root.filter(|r| !r.is_empty()).unwrap_or(old_root.clone());
        // Changing the folders or the root changes every session's launch dirs (cwd / `--add-dir`),
        // so all tabs relaunch to pick them up; an account change relaunches just that tab.
        let folders_changed = old_folders != folders || old_root != root;
        if let Some((_, meta)) = self
            .metadata
            .lock()
            .unwrap()
            .iter_mut()
            .find(|(n, _)| n == name)
        {
            meta.accounts = accounts.clone();
            meta.folders = folders.clone();
            meta.root = root.clone();
            meta.instructions = instructions.clone();
            if let Some(color) = &color {
                meta.color = color.clone();
            }
            // A tab pinned to an account the workspace no longer binds for its agent goes back to
            // the workspace's first.
            for spec in &mut meta.sessions {
                let bound = |id: &String| {
                    accounts
                        .iter()
                        .any(|a| a.agent == spec.agent && a.id == *id)
                };
                if spec.account.as_ref().is_some_and(|id| !bound(id)) {
                    spec.account = None;
                    spec.resume_id = None;
                }
            }
        }
        let sessions_after: Vec<SessionSpec> = self
            .metadata
            .lock()
            .unwrap()
            .iter()
            .find(|(n, _)| n == name)
            .map(|(_, meta)| meta.sessions.clone())
            .unwrap_or_default();
        let mut warning = None;
        for (session, after) in sessions.iter().zip(&sessions_after) {
            let account_changed =
                session_account(&old_accounts, session) != session_account(&accounts, after);
            if account_changed || folders_changed {
                self.manager.dispose(&session.id);
                warning = warning.or(self.start_session(
                    name,
                    &root,
                    &folders,
                    &accounts,
                    instructions.as_deref(),
                    after,
                ));
                // Tell viewports to re-attach, so the terminal shows the relaunched agent.
                let _ = self.reset_tx.send(session.id.clone());
            }
        }

        // Rename last, once everything else applied. Sessions keep their ids and their agents
        // resolve the workspace name fresh from metadata, so no relaunch is needed; just re-key the
        // entry and drop the old name's directory watches (new ones re-register on the next list).
        let final_name = match rename {
            Some(target) => {
                if let Some(entry) = self
                    .metadata
                    .lock()
                    .unwrap()
                    .iter_mut()
                    .find(|(n, _)| n == name)
                {
                    entry.0 = target.clone();
                }
                for (workspace, _) in self.shells.lock().unwrap().iter_mut() {
                    if workspace == name {
                        *workspace = target.clone();
                    }
                }
                self.browser.rename_workspace(name, &target);
                self.watcher.unwatch_workspace(name);
                target
            }
            None => name.to_string(),
        };

        // The workspace root is a synthetic listing of its folders, so no filesystem watcher fires
        // when they change. Push a fresh root listing so the file tree shows the new folder set.
        if folders_changed {
            let _ = self.dir_change_tx.send((final_name.clone(), String::new()));
        }

        self.persist();
        self.emit_change();
        Ok(OpenResult {
            workspace: final_name,
            warning,
        })
    }

    /// Launches a space's tabs, wires their status watchers, and records its metadata. A tab that
    /// has a captured `resume_id` resumes its prior conversation instead of starting fresh.
    fn spawn_space(&self, space: PersistedSpace) -> Option<String> {
        let mut warning = None;
        for session in &space.sessions {
            warning = warning.or(self.start_session(
                &space.name,
                &space.root,
                &space.folders,
                &space.accounts,
                space.instructions.as_deref(),
                session,
            ));
        }
        self.register_space(space);
        warning
    }

    /// Records a space's metadata (name, folders, accounts, tabs) without spawning any of its
    /// sessions. Used by the lazy startup restore; `spawn_space` calls it after starting the tabs.
    fn register_space(&self, space: PersistedSpace) {
        self.metadata.lock().unwrap().push((
            space.name,
            WorkspaceMeta {
                folders: space.folders,
                root: space.root,
                accounts: space.accounts,
                sessions: space.sessions,
                instructions: space.instructions,
                color: space.color,
            },
        ));
    }

    /// Starts a restored tab's backend the first time it's attached (lazy restore). Restored tabs
    /// are registered without a running process; this spawns one on demand from the tab's persisted
    /// spec. A no-op when the session is already live (or unknown), so re-attaching is cheap.
    pub fn ensure_session(&self, session_id: &str) {
        if self.manager.get(session_id).is_some() || self.manager.get_chat(session_id).is_some() {
            return;
        }
        let ctx = {
            let metadata = self.metadata.lock().unwrap();
            metadata.iter().find_map(|(name, meta)| {
                meta.sessions
                    .iter()
                    .find(|s| s.id == session_id)
                    .map(|spec| {
                        (
                            name.clone(),
                            spec.clone(),
                            meta.root.clone(),
                            meta.folders.clone(),
                            meta.accounts.clone(),
                            meta.instructions.clone(),
                        )
                    })
            })
        };
        let Some((workspace, spec, root, folders, accounts, instructions)) = ctx else {
            return;
        };
        self.start_session(
            &workspace,
            &root,
            &folders,
            &accounts,
            instructions.as_deref(),
            &spec,
        );
        self.emit_change();
    }

    /// Starts (or restarts) one session's PTY, keyed by its id, and wires its status watcher.
    /// The environment an account's agent runs under: the daemon's child environment with the
    /// shell-resolved `PATH` when set (so a GUI-launched app's agents find their binaries, without
    /// touching this process's own), and the account profile's config dir bound for the provider
    /// (made if missing). `false` when the account has no profile: the base environment then.
    pub(crate) fn launch_env(
        &self,
        account: &str,
        provider_key: &str,
    ) -> (Vec<(String, String)>, bool) {
        let (env, dirs, configured) = self.resolved_env(account, provider_key);
        for dir in &dirs {
            let _ = fs::create_dir_all(dir);
        }
        (env, configured)
    }

    /// The environment every session starts from, before its account's: programs are found in it
    /// as the agents find them.
    pub(crate) fn machine_env(&self) -> Vec<(String, String)> {
        let mut env: Vec<(String, String)> = crate::system::child_env();
        if let Some(path) = &self.launch_path {
            match env.iter_mut().find(|(key, _)| key == "PATH") {
                Some(entry) => entry.1 = path.clone(),
                None => env.push(("PATH".to_string(), path.clone())),
            }
        }
        env
    }

    /// The same, making nothing: with the config dirs it would make.
    fn resolved_env(
        &self,
        account: &str,
        provider_key: &str,
    ) -> (Vec<(String, String)>, Vec<String>, bool) {
        let base_env = self.machine_env();
        match load_account_profile(account, &accounts_dir()) {
            Ok(profile) => {
                let resolved = resolve_launch_env(&profile, provider_key, &base_env);
                (resolved.env, resolved.ensure_dirs, true)
            }
            Err(_) => (base_env, Vec::new(), false),
        }
    }

    /// An agent's integrations for an account, to read and change: the agent's adapter, the
    /// account's file, and the environment to run the agent's CLI under there.
    pub fn integration_target(
        &self,
        agent: &str,
        account: &str,
    ) -> Result<crate::integrations::Target, String> {
        let provider = crate::providers::provider(agent)
            .ok_or_else(|| format!("No agent is called \"{agent}\"."))?;
        // One without its own login would run under the default account's, and change that.
        let bound = load_account_profile(account, &accounts_dir())
            .is_ok_and(|profile| profile.providers.contains_key(agent));
        if account != DEFAULT_ACCOUNT && !bound {
            return Err(format!("The account \"{account}\" has no {agent} login."));
        }
        let (env, _) = self.launch_env(account, provider.key());
        let mut folders: Vec<PathBuf> = dirs::home_dir().into_iter().collect();
        {
            let metadata = self.metadata.lock().unwrap();
            for (_, meta) in metadata.iter() {
                let (cwd, rest) = session_dirs(&meta.root, &meta.folders);
                folders.push(PathBuf::from(cwd));
                folders.extend(rest.into_iter().map(PathBuf::from));
            }
        }
        crate::integrations::Target::new(provider, account, env, folders, None)
            .ok_or_else(|| format!("Integrations aren't managed for {agent} yet."))
    }

    /// The other accounts whose agent reads the target's file too.
    fn integrations_shared_with(&self, target: &crate::integrations::Target) -> Vec<String> {
        let Some(provider) = crate::providers::provider(&target.agent) else {
            return Vec::new();
        };
        let mut names: Vec<String> = fs::read_dir(accounts_dir())
            .into_iter()
            .flatten()
            .flatten()
            .map(|entry| entry.file_name().to_string_lossy().into_owned())
            .filter(|name| {
                load_account_profile(name, &accounts_dir())
                    .is_ok_and(|profile| profile.providers.contains_key(provider.key()))
            })
            .collect();
        names.push(DEFAULT_ACCOUNT.to_string());
        names.sort();
        names.dedup();
        names.retain(|name| {
            *name != target.account && {
                let (env, _, _) = self.resolved_env(name, provider.key());
                crate::integrations::file_of(provider, Some(&env)).as_ref() == Some(&target.file)
            }
        });
        names
    }

    /// A target's integrations as a message.
    pub fn integrations_message(
        &self,
        target: &crate::integrations::Target,
        items: Result<Vec<soromi_protocol::Integration>, String>,
        note: Option<String>,
    ) -> soromi_protocol::ServerMessage {
        let (items, error) = match items {
            Ok(items) => (items, None),
            Err(error) => (Vec::new(), Some(error)),
        };
        soromi_protocol::ServerMessage::Integrations {
            agent: target.agent.clone(),
            account: target.account.clone(),
            path: target.display_path(),
            items,
            shared_with: self.integrations_shared_with(target),
            note,
            error,
        }
    }

    /// Why an agent's integrations for an account cannot be had at all, as a message.
    pub fn integrations_unknown(
        agent: &str,
        account: &str,
        error: String,
    ) -> soromi_protocol::ServerMessage {
        soromi_protocol::ServerMessage::Integrations {
            agent: agent.to_string(),
            account: account.to_string(),
            path: String::new(),
            items: Vec::new(),
            shared_with: Vec::new(),
            note: None,
            error: Some(error),
        }
    }

    /// An agent's integrations for an account as a message: listed, asked afresh of the agent's
    /// CLI when `fresh`, or why they could not be. `note` rides along (what a change left out).
    pub async fn integrations(
        &self,
        target: &crate::integrations::Target,
        fresh: bool,
        note: Option<String>,
    ) -> soromi_protocol::ServerMessage {
        match crate::integrations::list(target, fresh).await {
            Ok(listing) => {
                let said: Vec<String> = note.into_iter().chain(listing.note).collect();
                let said = (!said.is_empty()).then(|| said.join(" "));
                self.integrations_message(target, Ok(listing.items), said)
            }
            Err(error) => self.integrations_message(target, Err(error), note),
        }
    }

    /// Returns an account warning if the profile could not be applied.
    fn start_session(
        &self,
        workspace: &str,
        root: &str,
        folders: &[String],
        accounts: &[AgentAccount],
        instructions: Option<&str>,
        session: &SessionSpec,
    ) -> Option<String> {
        let parsed = match parse_agent_command(&session.agent) {
            Ok(parsed) => parsed,
            Err(_) => return Some(format!("agent command for \"{workspace}\" is empty")),
        };

        // Run at the picked folders, not their common parent: cwd is the first folder and the
        // rest are named via the provider's add-dir flag, so the agent's scope is exactly them.
        let (cwd, extra_dirs) = session_dirs(root, folders);
        let command = basename(&parsed.command);
        let provider = crate::providers::provider(command);
        let account = session_account(accounts, session);
        let mut args = parsed.args;
        if let Some(provider) = provider {
            // Name each extra folder, append the workspace instructions to the system prompt, and
            // resume this tab's prior conversation, each per the provider's own mechanism.
            if let Some(flag) = provider.add_dir_flag() {
                for dir in &extra_dirs {
                    args.push(flag.to_string());
                    args.push(dir.clone());
                }
            }
            if let Some(text) = instructions.map(str::trim).filter(|t| !t.is_empty())
                && let Some(flag) = provider.system_prompt_flag()
            {
                args.push(flag.to_string());
                args.push(text.to_string());
            }
            // Pin the conversation to a Soromi-owned id so a mode switch (terminal <-> chat) always
            // resumes the *same* conversation, no matter what. New sessions use their own `session.id`
            // as the conversation id; pre-existing tabs keep the id captured from their first run (so
            // history isn't orphaned). When the transcript already exists we `--resume` it; otherwise
            // we start it fresh with our pinned id via `--session-id`. A provider that can't pin
            // (no `--session-id`) or can't resume no-ops both and just starts fresh.
            let convo_id = session
                .resume_id
                .clone()
                .unwrap_or_else(|| session.id.clone());
            let config_dir = provider_config_dir(&account, provider);
            // Only resume an id the agent would recognize: a captured `resume_id`, or our `session.id`
            // when the provider pinned it. A provider that can't pin (Codex) must not be handed our
            // `session.id` — it was never a conversation there, so `resume <that>` errors; start fresh
            // and let its first turn's hook capture the real id for next time.
            let resumable = session.resume_id.is_some() || provider.can_pin_session_id();
            if resumable && provider.resume_available(&config_dir, &cwd, &convo_id) {
                provider.apply_resume(&mut args, &convo_id);
            } else {
                provider.apply_session_id(&mut args, &convo_id);
            }
        }

        let (mut env, configured) = self.launch_env(&account, basename(&parsed.command));
        let warning = (!configured).then(|| {
            format!(
                "account \"{account}\" is not configured; running under the default environment"
            )
        });

        // Identify this session to the agent hooks (the bridge reads these), so their events
        // map back to it and reach this daemon's socket.
        upsert_env(&mut env, "SOROMI_SESSION", session.id.clone());
        upsert_env(
            &mut env,
            "SOROMI_HOME",
            soromi_home().to_string_lossy().into_owned(),
        );

        // Install Soromi's event hooks into the agent's config dir, so permission / done events
        // reach the daemon reliably (no terminal parsing).
        if let Some(provider) = provider {
            let config_dir = config_dir_from(
                &env,
                provider.config_env_var(),
                provider.default_config_dir(),
            );
            let _ = provider.install_hooks(&config_dir);
        }

        // Headless "chat" mode, per-turn backend (Codex): each turn is its own `codex exec` process,
        // so there's no persistent launch here — the session builds each turn's command from the
        // provider. Runs before the stream-json branch since Codex has no `headless_stream_json_args`.
        if session.mode == SessionMode::Chat
            && let Some(provider) = provider
            && provider.chat_is_per_turn()
        {
            let program = parsed.command.clone();
            let resume_id = session.resume_id.clone();
            // What was said before, from the agent's own record of the conversation: it does not
            // replay it when a turn resumes it. Read on the side, put ahead of anything said since.
            let earlier = resume_id.as_deref().and_then(|convo| {
                provider.transcript_path(&provider_config_dir(&account, provider), &cwd, convo)
            });
            let cwd = cwd.clone();
            let env = env.clone();
            let id = session.id.clone();
            let permission_mode = session.permission_mode;
            let model = session.model.clone();
            let effort = session.effort.clone();
            let spawned = self.manager.ensure_chat(&session.id, move || {
                let chat = ExecChatSession::spawn(
                    provider,
                    &program,
                    &cwd,
                    Some(&env),
                    Vec::new(),
                    resume_id,
                    permission_mode,
                    model,
                    effort,
                )?;
                if let Some(path) = earlier {
                    let log = chat.chat_log().clone();
                    let run = log.id();
                    tokio::task::spawn_blocking(move || {
                        log.put_before(&run, read_transcript_seed(&path, provider));
                    });
                }
                Ok(ChatSession::Exec(chat))
            });
            if let Ok(sess) = spawned {
                self.watch_chat(workspace, &id, &sess);
            }
            return warning;
        }

        // Headless "chat" mode, persistent stream-json backend (Claude): one long-lived process. The
        // base flags go in front of the shared args (add-dir / system-prompt / session-id/resume).
        // A provider with neither backend falls through to the terminal.
        if session.mode == SessionMode::Chat
            && let Some(provider) = provider
            && let Some(base) = provider.headless_stream_json_args()
        {
            let mut chat_args = base;
            // The persisted permission mode (the composer dropdown's choice) — the initial
            // `--permission-mode`; changed live thereafter via `set_permission_mode`.
            if let Some(flag) = provider.permission_flag(session.permission_mode) {
                chat_args.push("--permission-mode".to_string());
                chat_args.push(flag);
            }
            // The persisted model + effort (the composer's model dropdown), changed live thereafter
            // via `set_model`. Absent = the provider default.
            if let Some(model) = &session.model {
                chat_args.push("--model".to_string());
                chat_args.push(model.clone());
            }
            if let Some(effort) = &session.effort {
                chat_args.push("--effort".to_string());
                chat_args.push(effort.clone());
            }
            chat_args.extend(args.iter().cloned());
            let program = parsed.command.clone();
            // Seed the chat log from the prior conversation's transcript so a resumed tab (e.g. one
            // switched over from a live terminal) shows its history right away — the CLI does not
            // replay it on stdout when resuming.
            let convo_id = session
                .resume_id
                .clone()
                .unwrap_or_else(|| session.id.clone());
            let config_dir = provider_config_dir(&account, provider);
            let transcript = provider
                .transcript_path(&config_dir, &cwd, &convo_id)
                .filter(|path| path.exists());
            // A long conversation takes a while to read, and this runs where the viewport's
            // messages are handled: its history is read on the side instead, and put ahead of
            // whatever the session has said by then. A short one is read here, as it is quick and
            // the tab then opens with its history already in it.
            let read_later = tokio::runtime::Handle::try_current().is_ok()
                && transcript
                    .as_ref()
                    .and_then(|path| fs::metadata(path).ok())
                    .is_some_and(|meta| meta.len() > SEED_INLINE_BYTES);
            let seed = match &transcript {
                Some(path) if !read_later => read_transcript_seed(path, provider),
                _ => Vec::new(),
            };
            let late_seed = transcript.filter(|_| read_later);
            let cwd = cwd.clone();
            let mut env = env.clone();
            for (key, value) in provider.headless_env() {
                if !env.iter().any(|(set, _)| set == key) {
                    env.push((key.to_string(), value.to_string()));
                }
            }
            let id = session.id.clone();
            let permission_mode = session.permission_mode;
            let spawned = self.manager.ensure_chat(&session.id, move || {
                let chat = StreamJsonSession::spawn(
                    provider,
                    &program,
                    &chat_args,
                    &cwd,
                    Some(&env),
                    seed,
                    permission_mode,
                )?;
                if let Some(path) = late_seed {
                    let log = chat.chat_log().clone();
                    let run = log.id();
                    tokio::task::spawn_blocking(move || {
                        log.put_before(&run, read_transcript_seed(&path, provider));
                    });
                }
                Ok(ChatSession::StreamJson(chat))
            });
            if let Ok(sess) = spawned {
                self.watch_chat(workspace, &id, &sess);
            }
            return warning;
        }

        let options = SessionOptions {
            agent: command.to_string(),
            command: parsed.command,
            args,
            cwd,
            env: Some(env),
            cols: 80,
            rows: 24,
        };
        if let Ok(sess) = self.manager.ensure(&session.id, options) {
            self.watch_status(&session.id, &sess);
        }
        warning
    }

    /// Like `watch_status`, but for a headless chat session: forwards its status to keep-awake and
    /// signals a change for that session so the sidebar updates. Its slash commands are not part of
    /// the summary; each attached viewport is sent them directly.
    ///
    /// Chat also has no agent hooks: its `can_use_tool` approval prompt is a stream-json control
    /// request, not a hook event, so `handle_agent_event` never runs for it. This watcher is
    /// therefore the notification source for chat — when the agent reaches an attention state
    /// (a permission prompt or a question) it plays the cue and fires the banner, gated on mute and
    /// focus exactly like the hook path.
    ///
    /// It is also what sends the session's queued messages: once a turn ends and the chat stays
    /// idle for [`QUEUE_SETTLE`], the oldest goes out as the next turn.
    fn watch_chat(&self, workspace: &str, session_id: &str, session: &Arc<ChatSession>) {
        // A backend that learns its agent's conversation id itself (Codex, on its first turn) has
        // it kept with the tab, so the conversation is picked up again after a restart.
        if let Some(mut resume_rx) = session.subscribe_resume_id() {
            let this = self.this.get().cloned();
            let tab = session_id.to_string();
            tokio::spawn(async move {
                loop {
                    let id = resume_rx.borrow_and_update().clone();
                    if let Some(id) = id
                        && let Some(service) = this.as_ref().and_then(std::sync::Weak::upgrade)
                    {
                        service.set_resume_id(&tab, id);
                    }
                    if resume_rx.changed().await.is_err() {
                        break;
                    }
                }
            });
        }
        let mut status_rx = session.subscribe_status();
        let mut subagents_rx = session.subscribe_subagents();
        let mut context_rx = session.subscribe_context();
        // Not kept alive by its own watcher: the loop ends when the session goes.
        let chat = Arc::downgrade(session);
        let queues = self.queues.clone();
        let keep_awake = self.keep_awake.clone();
        let change_tx = self.change_tx.clone();
        let notifications = self.notifications.clone();
        let sound = self.sound.clone();
        let presence = self.presence.clone();
        let touched = self.touched.clone();
        let workspace = workspace.to_string();
        let session_id = session_id.to_string();
        tokio::spawn(async move {
            // The backends re-send an unchanged status and context on almost every frame; only a
            // real change is worth telling viewports about.
            let mut last_status = *status_rx.borrow();
            let mut last_context = *context_rx.borrow();
            // Armed when a turn ends; the queue's next message goes out when it fires.
            let settle = tokio::time::sleep(QUEUE_SETTLE);
            tokio::pin!(settle);
            let mut settling = false;
            let changed = || {
                let _ = change_tx.send(Change::Session(session_id.clone()));
            };
            loop {
                tokio::select! {
                    result = status_rx.changed() => {
                        if result.is_err() { break }
                        let status = *status_rx.borrow_and_update();
                        keep_awake.handle(&session_id, awake_status(status, &subagents_rx.borrow()));
                        if status != last_status {
                            // A turn ended: the queue goes on once the chat has stayed idle.
                            if status == Status::Idle {
                                settle
                                    .as_mut()
                                    .reset(tokio::time::Instant::now() + QUEUE_SETTLE);
                                settling = true;
                            } else {
                                settling = false;
                            }
                            last_status = status;
                            touch(&touched, &session_id);
                            changed();
                        }

                        // Notify on entering an attention state, unless muted. With the user
                        // looking at the app, only a paired device is told.
                        if let Some(cue) = cue_for(status)
                            && !notifications.is_muted(&workspace)
                        {
                            let audience = presence.audience();
                            if audience.shown_here() {
                                sound.play(cue);
                            }
                            // Waiting on a tool request: the banner says what it asks, and a
                            // device can answer it from there.
                            if status == Status::WaitingInput {
                                notifications.fire_waiting(
                                    &workspace,
                                    &session_id,
                                    cue_text(cue),
                                    audience,
                                );
                            } else {
                                notifications.fire(
                                    &workspace,
                                    Some(&session_id),
                                    cue_text(cue),
                                    audience,
                                );
                            }
                        }
                    }
                    // The running sub-agents changed (a Task spawned or finished), so the chat tab's
                    // "agents working" panel updates live.
                    result = subagents_rx.changed() => {
                        if result.is_err() { break }
                        let status = awake_status(last_status, &subagents_rx.borrow_and_update());
                        keep_awake.handle(&session_id, status);
                        changed();
                    }
                    // The context token count changed (a turn reported usage), so the composer's
                    // context meter updates.
                    result = context_rx.changed() => {
                        if result.is_err() { break }
                        let context = *context_rx.borrow_and_update();
                        if context != last_context {
                            last_context = context;
                            changed();
                        }
                    }
                    // The chat has stayed idle since its turn ended: the next queued message goes.
                    () = &mut settle, if settling => {
                        settling = false;
                        if *status_rx.borrow() != Status::Idle {
                            continue;
                        }
                        let Some(chat) = chat.upgrade() else { break };
                        let next = queues.lock().unwrap().next(&session_id);
                        if let Some(turn) = next {
                            changed();
                            // Not awaited: a per-turn agent (Codex) runs the whole turn in
                            // `send_turn`, and this loop has its status to follow meanwhile.
                            tokio::spawn(async move { chat.send_turn(&turn.text, &turn.files).await });
                        }
                    }
                }
            }
        });
    }

    /// Queues a chat turn, to be sent once the running one ends (see [`Self::watch_chat`]). With
    /// the agent idle there is nothing to wait for: the queue is let go and its oldest message is
    /// sent now, which is this one unless others were held back.
    pub fn queue_turn(&self, session_id: &str, text: String, files: Vec<ChatFile>) {
        let Some(chat) = self.get_chat(session_id) else {
            return;
        };
        let next = {
            let mut queues = self.queues.lock().unwrap();
            queues.push(session_id, text, files);
            if chat.status() == Status::Idle {
                queues.resume(session_id);
                queues.next(session_id)
            } else {
                None
            }
        };
        self.emit_session(session_id);
        if let Some(turn) = next {
            tokio::spawn(async move { chat.send_turn(&turn.text, &turn.files).await });
        }
    }

    /// Takes a message out of a chat's queue: `send` sends it now (steering a running turn, and
    /// letting a held queue go after it), otherwise it is dropped.
    pub fn unqueue_turn(&self, session_id: &str, id: &str, send: bool) {
        let turn = {
            let mut queues = self.queues.lock().unwrap();
            let turn = queues.take(session_id, id);
            if turn.is_some() && send {
                queues.resume(session_id);
            }
            turn
        };
        let Some(turn) = turn else {
            return;
        };
        self.emit_session(session_id);
        if send && let Some(chat) = self.get_chat(session_id) {
            tokio::spawn(async move { chat.send_turn(&turn.text, &turn.files).await });
        }
    }

    /// Changes what a queued message says, keeping its place and files. Returns whether it was
    /// still queued.
    pub fn edit_queued(&self, session_id: &str, id: &str, text: String) -> bool {
        let edited = self.queues.lock().unwrap().edit(session_id, id, text);
        if edited {
            self.emit_session(session_id);
        }
        edited
    }

    /// The whole of a queued message, while it is queued.
    pub fn queued_text(&self, session_id: &str, id: &str) -> Option<String> {
        self.queues.lock().unwrap().text(session_id, id)
    }

    /// Holds a chat's queue: its turn is being stopped, which is no time to send the next message.
    pub fn pause_queue(&self, session_id: &str) {
        if self.queues.lock().unwrap().pause(session_id) {
            self.emit_session(session_id);
        }
    }

    /// Lets a held queue go again: a turn was sent by hand, and the queue follows it once it ends.
    pub fn resume_queue(&self, session_id: &str) {
        if self.queues.lock().unwrap().resume(session_id) {
            self.emit_session(session_id);
        }
    }

    /// Forwards a session's parsed status to keep-awake and the rail (change events). Sound and
    /// notifications come from the agent hooks (reliable), not this heuristic status parser.
    fn watch_status(&self, session_id: &str, session: &Session) {
        let mut status_rx = session.subscribe_status();
        let mut subagents_rx = session.subscribe_subagents();
        let mut activity_rx = session.subscribe_activity();
        let keep_awake = self.keep_awake.clone();
        let change_tx = self.change_tx.clone();
        let touched = self.touched.clone();
        let session_id = session_id.to_string();
        tokio::spawn(async move {
            // A hook re-sends `Thinking` on every tool start; only a real change is worth sending.
            let mut last_status = *status_rx.borrow();
            let changed = || {
                let _ = change_tx.send(Change::Session(session_id.clone()));
            };
            loop {
                tokio::select! {
                    result = status_rx.changed() => {
                        if result.is_err() { break }
                        let status = *status_rx.borrow_and_update();
                        keep_awake.handle(&session_id, awake_status(status, &subagents_rx.borrow()));
                        if status != last_status {
                            last_status = status;
                            touch(&touched, &session_id);
                            changed();
                        }
                    }
                    // The running sub-agents changed (a Task spawned or finished), so the sidebar
                    // nests them under the tab live.
                    result = subagents_rx.changed() => {
                        if result.is_err() { break }
                        let status = awake_status(last_status, &subagents_rx.borrow_and_update());
                        keep_awake.handle(&session_id, status);
                        changed();
                    }
                    // The current activity changed (a tool started or finished), so the tab's live
                    // subtitle updates.
                    result = activity_rx.changed() => {
                        if result.is_err() { break }
                        activity_rx.borrow_and_update();
                        changed();
                    }
                }
            }
        });
    }

    /// Handles an agent-hook event (from the socket listener): resolves the session's workspace,
    /// and if it is not muted, plays the cue and fires a banner. `agent` is the source that fired
    /// it (e.g. `claude`), named in the banner when present.
    pub fn handle_agent_event(&self, session_id: &str, cue: Cue, agent: Option<&str>) {
        // Reflect the event in the tab's status (the reliable, per-agent-normalized signal),
        // regardless of focus or mute; only the sound and banner below are conditional.
        let status = match cue {
            Cue::Complete => Status::Done,
            Cue::Request => Status::WaitingInput,
            Cue::Question => Status::Blocked,
        };
        if let Some(session) = self.manager.get(session_id) {
            session.set_hook_status(status);
        }

        let workspace = {
            let metadata = self.metadata.lock().unwrap();
            metadata
                .iter()
                .find(|(_, meta)| meta.sessions.iter().any(|s| s.id == session_id))
                .map(|(name, _)| name.clone())
        };
        let Some(workspace) = workspace else {
            return;
        };
        if self.notifications.is_muted(&workspace) {
            return;
        }
        // While the user is looking at the app, a sound and banner here add nothing; only a paired
        // device is told then.
        let audience = self.presence.audience();
        if audience.shown_here() {
            self.sound.play(cue);
        }
        let text = match agent {
            Some(agent) => format!("({agent}) {}", cue_text(cue)),
            None => cue_text(cue).to_string(),
        };
        self.notifications
            .fire(&workspace, Some(session_id), &text, audience);
    }

    /// Records that a session has gone idle (Claude's idle notification). Status only: unlike
    /// `handle_agent_event` it plays no sound and fires no banner, because an agent going quiet is
    /// not an event worth interrupting the user for.
    pub fn handle_agent_idle(&self, session_id: &str) {
        if let Some(session) = self.manager.get(session_id) {
            session.set_hook_status(Status::Idle);
        }
    }

    /// Records that a session is working (Claude's UserPromptSubmit / PreToolUse hooks): marks the
    /// tab running and restarts the idle-decay clock. This is the reliable, per-agent "working"
    /// signal — far better than scraping the terminal spinner, whose wording keeps changing. Status
    /// only: an agent starting work fires no sound or banner.
    pub fn handle_agent_active(&self, session_id: &str) {
        if let Some(session) = self.manager.get(session_id) {
            session.mark_active();
        }
    }

    /// A tool is starting (Claude's PreToolUse hook): keep an in-progress turn marked running and
    /// refresh its idle-decay clock, but never resurrect a turn a hook already settled (a late,
    /// out-of-order PreToolUse delivered after Stop must not flip a finished tab back to "running").
    pub fn handle_agent_tool_active(&self, session_id: &str) {
        if let Some(session) = self.manager.get(session_id) {
            session.mark_tool_active();
        }
    }

    fn persist(&self) {
        let spaces: Vec<PersistedSpace> = self
            .metadata
            .lock()
            .unwrap()
            .iter()
            .map(|(name, meta)| PersistedSpace {
                name: name.clone(),
                folders: meta.folders.clone(),
                root: meta.root.clone(),
                accounts: meta.accounts.clone(),
                sessions: meta.sessions.clone(),
                instructions: meta.instructions.clone(),
                color: meta.color.clone(),
                agent: None,
                account: None,
            })
            .collect();
        save_spaces(&spaces);
    }

    fn emit_change(&self) {
        let _ = self.change_tx.send(Change::Structure);
    }

    fn emit_session(&self, session_id: &str) {
        let _ = self.change_tx.send(Change::Session(session_id.to_string()));
    }

    fn emit_global(&self) {
        let _ = self.change_tx.send(Change::Global);
    }
}

fn new_session_id() -> String {
    uuid::Uuid::new_v4().to_string()
}

/// The provider an agent command runs, if it is one Soromi knows.
fn provider_of(agent: &str) -> Option<&'static dyn crate::providers::Provider> {
    let command = parse_agent_command(agent).ok()?.command;
    crate::providers::provider(basename(&command))
}

/// Marks a session as changed now, and says when that was.
fn touch(touched: &Mutex<HashMap<String, u32>>, session: &str) -> u32 {
    let now = unix_seconds(std::time::SystemTime::now());
    touched.lock().unwrap().insert(session.to_string(), now);
    now
}

fn unix_seconds(time: std::time::SystemTime) -> u32 {
    time.duration_since(std::time::UNIX_EPOCH)
        .map(|since| u32::try_from(since.as_secs()).unwrap_or(u32::MAX))
        .unwrap_or(0)
}

fn basename(command: &str) -> &str {
    command.rsplit(['/', '\\']).next().unwrap_or(command)
}

/// The client the agents' usage is asked for with: one for the daemon, so the connections it has
/// open are used again instead of each round setting up its own.
fn http_client() -> reqwest::Client {
    static CLIENT: std::sync::LazyLock<reqwest::Client> =
        std::sync::LazyLock::new(reqwest::Client::new);
    CLIENT.clone()
}

/// The longest transcript a chat tab's history is read from before the tab starts; a longer one is
/// read while it runs.
const SEED_INLINE_BYTES: u64 = 2 * 1024 * 1024;

/// Reads a conversation's on-disk transcript into chat events, so a resumed headless chat backend
/// starts with its history. Best-effort: an unreadable or malformed transcript yields no events
/// rather than failing the launch.
fn read_transcript_seed(
    path: &Path,
    provider: &dyn crate::providers::Provider,
) -> Vec<soromi_protocol::ChatEvent> {
    let Ok(contents) = fs::read_to_string(path) else {
        return Vec::new();
    };
    // Each entry once, where it first appears: the file can hold old messages a second time,
    // further down than newer ones.
    let mut reader = crate::transcript::Reader::new(Some(provider));
    contents
        .lines()
        .flat_map(|line| reader.read(line))
        .collect()
}

/// A short "last activity" for a restored session's subtitle, from the tail of its transcript: the
/// last thing the agent said (its first line, trimmed) or, failing that, the last tool it ran.
/// Parses from the end and stops at the first renderable event, so it reads only a few lines.
fn last_transcript_activity(
    path: &Path,
    provider: &dyn crate::providers::Provider,
) -> Option<String> {
    use soromi_protocol::ChatEvent;
    let contents = fs::read_to_string(path).ok()?;
    // The end of the conversation is its last new entry, which need not be the file's last line.
    for line in crate::transcript::entries(&contents, provider)
        .into_iter()
        .rev()
    {
        for event in provider.parse_transcript_line(line).into_iter().rev() {
            match event {
                ChatEvent::Assistant { text } => {
                    let summary =
                        truncate_chars(text.trim().lines().next().unwrap_or("").trim(), 60);
                    if !summary.is_empty() {
                        return Some(summary);
                    }
                }
                ChatEvent::Tool {
                    name,
                    path,
                    body,
                    tool_kind,
                    ..
                } => {
                    return Some(tool_activity(
                        tool_kind,
                        &name,
                        path.as_deref(),
                        body.as_deref(),
                    ));
                }
                _ => {}
            }
        }
    }
    None
}

/// A one-line label for a tool call (used as a restored session's last-activity subtitle). Keyed off
/// the provider-agnostic [`ToolKind`]; `name` is the fallback label for uncategorized tools.
fn tool_activity(kind: ToolKind, name: &str, path: Option<&str>, body: Option<&str>) -> String {
    let file = || path.and_then(|p| p.rsplit('/').next()).unwrap_or("a file");
    match kind {
        ToolKind::Run => format!(
            "Ran {}",
            truncate_chars(body.and_then(|b| b.lines().next()).unwrap_or("").trim(), 40)
        ),
        ToolKind::Edit => format!("Edited {}", file()),
        ToolKind::Write => format!("Wrote {}", file()),
        ToolKind::Read => format!("Read {}", file()),
        _ => name.to_string(),
    }
}

/// Truncates to `max` chars with a trailing ellipsis (char-safe, unlike byte slicing).
/// What a conversation is about, as a tab's name: its title or first prompt on one line, cut to
/// the length a resumed conversation's title is.
fn topic_of(text: &str) -> String {
    let line = text.split_whitespace().collect::<Vec<_>>().join(" ");
    truncate_chars(&line, RESUMED_TITLE_CHARS)
}

fn truncate_chars(text: &str, max: usize) -> String {
    if text.chars().count() <= max {
        return text.to_string();
    }
    let truncated: String = text.chars().take(max).collect();
    format!("{truncated}…")
}

/// What a new shell is called: the folder it starts in (`root` for the workspace's root), numbered
/// when another shell of the workspace already has that name.
fn shell_title(folder: &str, peers: &[&str]) -> String {
    let base = folder
        .trim_end_matches('/')
        .rsplit('/')
        .next()
        .filter(|name| !name.is_empty() && *name != ".")
        .unwrap_or("root");
    if !peers.contains(&base) {
        return base.to_string();
    }
    (2..)
        .map(|index| format!("{base} {index}"))
        .find(|title| !peers.contains(&title.as_str()))
        .unwrap_or_else(|| base.to_string())
}

/// A provider's config dir for an account: its profile `configDir` if set, else the provider's
/// config env var (e.g. `CLAUDE_CONFIG_DIR` / `CODEX_HOME`), else `~/<default>`.
pub(crate) fn provider_config_dir(
    account: &str,
    provider: &dyn crate::providers::Provider,
) -> PathBuf {
    if let Ok(profile) = load_account_profile(account, &accounts_dir())
        && let Some(dir) = profile
            .providers
            .get(provider.key())
            .and_then(|entry| entry.config_dir.as_ref())
    {
        let home = dirs::home_dir()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned();
        return PathBuf::from(expand_home(dir, &home));
    }
    std::env::var(provider.config_env_var())
        .map(PathBuf::from)
        .unwrap_or_else(|_| {
            dirs::home_dir()
                .unwrap_or_default()
                .join(provider.default_config_dir())
        })
}

/// A usage entry (no windows) for a signed-in account whose login lacks the usage scope: the
/// endpoint returned 401/403. The note tells the user how to enable it.
fn usage_scope_note(provider: &dyn crate::providers::Provider) -> soromi_protocol::AgentUsage {
    usage_note(
        provider,
        "This account's login can't read usage. Re-run the login for this account (open a tab on \
         it and sign in again) to enable it.",
    )
}

/// A usage entry (no windows) for a signed-in account whose usage could not be read right now (rate
/// limit or server error). Cached briefly, so a refresh soon after may recover.
fn usage_temporary_note(provider: &dyn crate::providers::Provider) -> soromi_protocol::AgentUsage {
    usage_note(
        provider,
        "Usage isn't available for this account right now (the provider may be rate-limiting). Try \
         refresh in a bit.",
    )
}

/// Builds a windows-less usage entry carrying a note, for an agent whose usage can't be shown.
fn usage_note(
    provider: &dyn crate::providers::Provider,
    note: &str,
) -> soromi_protocol::AgentUsage {
    soromi_protocol::AgentUsage {
        agent: provider.key().to_string(),
        plan: None,
        windows: Vec::new(),
        note: Some(note.to_string()),
    }
}

/// The agent's config dir: the resolved env var if set, else `~/<default>`.
fn config_dir_from(env: &[(String, String)], var: &str, default: &str) -> PathBuf {
    env.iter()
        .find(|(key, _)| key == var)
        .map(|(_, value)| PathBuf::from(value))
        .unwrap_or_else(|| dirs::home_dir().unwrap_or_default().join(default))
}

/// Sets or replaces an env var in a launch env list.
fn upsert_env(env: &mut Vec<(String, String)>, key: &str, value: String) {
    if let Some(slot) = env.iter_mut().find(|(k, _)| k == key) {
        slot.1 = value;
    } else {
        env.push((key.to_string(), value));
    }
}

/// The banner text for an agent-event cue.
/// What keep-awake is told a session is doing. A session is at work while its own turn runs, and
/// also while agents it started in the background still do: its turn is over and its status says
/// idle, but putting the machine to sleep then would stop them halfway.
fn awake_status(status: Status, subagents: &[SubAgent]) -> Status {
    if subagents
        .iter()
        .any(|agent| agent.status == Status::Thinking)
    {
        Status::Thinking
    } else {
        status
    }
}

/// Where the person is, as far as banners go. `focused`: the app window on this computer is being
/// looked at. `here`: someone is using this computer, in any app. Both are set by the shell and
/// false by default, so a daemon without it fires everywhere. `on_device`: a paired device drives
/// the sessions, or did when its app went away and nobody here has acted since.
#[derive(Default)]
struct Presence {
    focused: AtomicBool,
    here: AtomicBool,
    on_device: AtomicBool,
}

impl Presence {
    fn audience(&self) -> Audience {
        audience_for(
            self.focused.load(Ordering::Relaxed),
            self.here.load(Ordering::Relaxed),
            self.on_device.load(Ordering::Relaxed),
        )
    }
}

/// Who a banner is for: the person on a device is told there, however the app on this computer
/// is; otherwise it depends on whether the app here is being looked at, or the computer used.
fn audience_for(focused: bool, here: bool, on_device: bool) -> Audience {
    if on_device {
        Audience::Elsewhere
    } else if focused {
        Audience::Devices
    } else if here {
        Audience::Computer
    } else {
        Audience::Everyone
    }
}

fn cue_text(cue: Cue) -> &'static str {
    match cue {
        Cue::Request => "needs your permission",
        Cue::Question => "is waiting for you",
        Cue::Complete => "finished",
    }
}

/// Resolves a session's working directories from the workspace root and its picked folders. The
/// whole folder (`["."]`) runs at the root; otherwise the session runs at the first folder and
/// the rest become extra working dirs (all absolute).
fn session_dirs(root: &str, folders: &[String]) -> (String, Vec<String>) {
    if folders.iter().all(|f| f == ".") {
        return (root.to_string(), Vec::new());
    }
    let abs: Vec<String> = folders
        .iter()
        .map(|folder| Path::new(root).join(folder).to_string_lossy().into_owned())
        .collect();
    let cwd = abs.first().cloned().unwrap_or_else(|| root.to_string());
    let extra = abs.into_iter().skip(1).collect();
    (cwd, extra)
}

/// The account bound to an agent, or the built-in `personal` default when unbound.
/// The account a session runs under: the one it was pinned to, or else its workspace's first for
/// its agent.
/// Takes a session's conversation from one of its agent's accounts to another, for it to resume
/// there. `false` when there was none, or the agent can't carry one over.
fn carry_conversation(
    session: &SessionSpec,
    root: &str,
    folders: &[String],
    from: &str,
    to: &str,
    replace: bool,
) -> bool {
    let command = parse_agent_command(&session.agent)
        .map(|parsed| parsed.command)
        .unwrap_or_default();
    let Some(provider) = crate::providers::provider(basename(&command)) else {
        return false;
    };
    let (cwd, _) = session_dirs(root, folders);
    let id = session.resume_id.as_deref().unwrap_or(&session.id);
    let from = provider_config_dir(from, provider);
    let to = provider_config_dir(to, provider);
    match provider.carry_conversation(&from, &to, &cwd, id, replace) {
        Ok(carried) => carried,
        Err(error) => {
            eprintln!(
                "soromi: could not carry {}'s conversation to another account: {error}",
                session.id
            );
            false
        }
    }
}

fn session_account(accounts: &[AgentAccount], session: &SessionSpec) -> String {
    session
        .account
        .clone()
        .unwrap_or_else(|| account_for(accounts, &session.agent))
}

/// What a session is pinned to when it is asked to run under `account`: nothing when that is its
/// workspace's first account for the agent (it then follows that one), the account otherwise.
fn pin_for(accounts: &[AgentAccount], agent: &str, account: Option<String>) -> Option<String> {
    account.filter(|id| *id != account_for(accounts, agent))
}

fn account_for(accounts: &[AgentAccount], agent: &str) -> String {
    accounts
        .iter()
        .find(|a| a.agent == agent)
        .map(|a| a.id.clone())
        .unwrap_or_else(|| DEFAULT_ACCOUNT.to_string())
}

/// The workspace's rail status: the most attention-worthy of its sessions.
fn aggregate_status(sessions: &[SessionSummary]) -> Status {
    let any = |status: Status| sessions.iter().any(|s| s.status == status);
    if any(Status::Thinking) {
        Status::Thinking
    } else if any(Status::WaitingInput) {
        Status::WaitingInput
    } else if any(Status::Blocked) {
        Status::Blocked
    } else if any(Status::Done) {
        Status::Done
    } else {
        Status::Idle
    }
}

/// Migrates a pre-tabs space (top-level `agent`/`account`, no `accounts`/`sessions`) into the
/// bindings-and-sessions shape. Returns true if anything was synthesized (so it is re-persisted).
fn migrate(space: &mut PersistedSpace) -> bool {
    let mut changed = false;
    if space.accounts.is_empty()
        && let Some(account) = space.account.take()
    {
        let agent = space.agent.clone().unwrap_or_else(|| "claude".to_string());
        space.accounts.push(AgentAccount { id: account, agent });
        changed = true;
    }
    if space.sessions.is_empty() {
        let agent = space
            .agent
            .clone()
            .or_else(|| space.accounts.first().map(|a| a.agent.clone()))
            .unwrap_or_else(|| "claude".to_string());
        space.sessions.push(SessionSpec {
            account: None,
            id: new_session_id(),
            agent,
            title: None,
            resume_id: None,
            mode: SessionMode::Terminal,
            permission_mode: PermissionMode::default(),
            model: None,
            effort: None,
            pinned: None,
        });
        changed = true;
    }
    if space.agent.take().is_some() {
        changed = true;
    }
    changed
}

/// Keeps only folders that still exist on disk. `.` (the whole work folder) is always kept;
/// if pruning removes everything, falls back to `["."]`.
fn existing_folders(root: &str, folders: &[String]) -> Vec<String> {
    let kept: Vec<String> = folders
        .iter()
        .filter(|folder| folder.as_str() == "." || Path::new(root).join(folder).is_dir())
        .cloned()
        .collect();
    if kept.is_empty() {
        vec![".".to_string()]
    } else {
        kept
    }
}

/// The absolute directory a listing reads from disk, or `None` when the listing is not a single
/// on-disk directory (the empty path of a multi-folder space just lists the declared folders).
fn listing_dir(root: &str, folders: &[String], path: &str) -> Option<PathBuf> {
    if path.is_empty() || path == "." {
        if folders.len() == 1 && folders[0] == "." {
            Some(PathBuf::from(root))
        } else {
            None
        }
    } else {
        resolve_within(Path::new(root), path)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::keep_awake::backend::NoopKeepAwake;
    use crate::notifications::notifier::NoopNotifier;
    use crate::sound::player::NoopSoundPlayer;

    fn service() -> Arc<WorkspaceService> {
        let notifications = Arc::new(NotificationController::new(Arc::new(NoopNotifier)));
        let keep_awake = Arc::new(KeepAwakeController::new(
            Arc::new(NoopKeepAwake),
            KeepAwakeMode::Off,
        ));
        WorkspaceService::new(notifications, keep_awake, Arc::new(NoopSoundPlayer), None)
    }

    #[tokio::test]
    async fn a_device_is_shown_under_the_name_it_gives_itself() {
        let service = service();
        let named = Arc::new(Mutex::new(Vec::new()));
        let record = named.clone();
        service.set_device_namer(Arc::new(move |id: &str, name: &str| {
            record
                .lock()
                .unwrap()
                .push((id.to_string(), name.to_string()));
        }));
        service.register_device_viewer(2, "My phone".into(), "phone");
        service.take_control(2);

        service.name_device("phone", "Pixel 9 Pro");

        assert_eq!(service.controller_name().as_deref(), Some("Pixel 9 Pro"));
        assert_eq!(
            *named.lock().unwrap(),
            vec![("phone".to_string(), "Pixel 9 Pro".to_string())]
        );
        // A link it opens later, dialed under its old name, is shown under the new one.
        service.register_device_viewer(3, "My phone".into(), "phone");
        service.take_control(3);
        assert_eq!(service.controller_name().as_deref(), Some("Pixel 9 Pro"));
    }

    #[test]
    fn a_session_is_marked_with_when_it_last_changed() {
        let touched = Mutex::new(HashMap::new());
        let before = unix_seconds(std::time::SystemTime::now());

        let at = touch(&touched, "s1");

        assert!(at >= before);
        assert_eq!(touched.lock().unwrap().get("s1"), Some(&at));
        assert_eq!(touched.lock().unwrap().get("s2"), None);
    }

    #[test]
    fn banners_follow_the_person() {
        // Nobody at the computer: everywhere, the phone in a pocket too.
        assert_eq!(audience_for(false, false, false), Audience::Everyone);
        // At the computer, in another app: shown here, not pushed.
        assert_eq!(audience_for(false, true, false), Audience::Computer);
        // Looking at the app: nothing here adds to it.
        assert_eq!(audience_for(true, true, false), Audience::Devices);
        // On a device, the app here being on screen or not says nothing about where they are.
        assert_eq!(audience_for(true, true, true), Audience::Elsewhere);
        assert_eq!(audience_for(false, true, true), Audience::Elsewhere);
        assert_eq!(audience_for(false, false, true), Audience::Elsewhere);
    }

    #[tokio::test]
    async fn banners_go_to_the_phone_that_drives_until_someone_here_acts() {
        let service = service();
        service.set_focused(true, true);
        service.register_viewer(1, "Mac".into());
        service.register_device_viewer(2, "Phone".into(), "phone");
        assert_eq!(service.presence.audience(), Audience::Devices);

        service.take_control(2);
        assert_eq!(service.presence.audience(), Audience::Elsewhere);

        // Put away: its link drops and the Mac stands in, but the phone is still where they are.
        service.unregister_viewer(2);
        assert!(service.is_controller(1));
        assert_eq!(service.presence.audience(), Audience::Elsewhere);

        // Someone at the Mac sends a message: they are here now.
        assert!(service.drives(1));
        assert_eq!(service.presence.audience(), Audience::Devices);
    }

    #[test]
    fn a_session_is_at_work_while_its_background_agents_are() {
        let agent = |status| SubAgent {
            id: None,
            name: "explore".into(),
            status,
            started_at: None,
        };

        // Its own turn is over, and an agent it started is still going.
        let running = [agent(Status::Done), agent(Status::Thinking)];
        assert_eq!(awake_status(Status::Idle, &running), Status::Thinking);
        assert_eq!(awake_status(Status::Done, &running), Status::Thinking);

        // Agents that have all stopped change nothing, and neither does having none.
        let stopped = [agent(Status::Done), agent(Status::Blocked)];
        assert_eq!(awake_status(Status::Done, &stopped), Status::Done);
        assert_eq!(awake_status(Status::Idle, &[]), Status::Idle);
        assert_eq!(
            awake_status(Status::WaitingInput, &[]),
            Status::WaitingInput
        );
    }

    #[tokio::test]
    #[serial_test::serial]
    async fn creates_lists_and_removes_a_space() {
        let home = tempfile::tempdir().unwrap();
        crate::home::set_soromi_home(Some(home.path().to_path_buf()));

        let root = tempfile::tempdir().unwrap();
        std::fs::write(root.path().join("readme.md"), "hi").unwrap();

        let service = service();
        let result = service
            .create_space(CreateSpaceInput {
                name: "kazomi".into(),
                root: root.path().to_string_lossy().into_owned(),
                agent: "/bin/cat".into(),
                account: "personal".into(),
                folders: None,
                accounts: None,
                color: None,
            })
            .unwrap();
        assert_eq!(result.workspace, "kazomi");

        let summaries = service.summaries();
        assert_eq!(summaries.len(), 1);
        assert_eq!(summaries[0].name, "kazomi");
        assert_eq!(summaries[0].folders, vec![".".to_string()]);
        assert_eq!(summaries[0].sessions.len(), 1);
        assert_eq!(summaries[0].accounts.len(), 1);
        assert_eq!(summaries[0].accounts[0].id, "personal");

        let listing = service.list_dir("kazomi", "");
        assert!(listing.iter().any(|entry| entry.name == "readme.md"));
        assert_eq!(service.read_file("kazomi", "readme.md", 1024).content, "hi");

        service.remove_space("kazomi");
        assert!(service.summaries().is_empty());

        service.dispose();
        crate::home::set_soromi_home(None);
    }

    #[test]
    fn a_shell_is_named_for_its_folder_and_numbered_when_taken() {
        assert_eq!(shell_title("", &[]), "root");
        assert_eq!(shell_title(".", &[]), "root");
        assert_eq!(shell_title("apps/mobile", &[]), "mobile");
        assert_eq!(shell_title("apps/mobile/", &["mobile"]), "mobile 2");
        assert_eq!(shell_title("", &["root", "root 2"]), "root 3");
    }

    #[tokio::test]
    #[serial_test::serial]
    async fn a_shell_is_listed_for_every_viewport_until_it_is_closed() {
        let home = tempfile::tempdir().unwrap();
        crate::home::set_soromi_home(Some(home.path().to_path_buf()));
        let root = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(root.path().join("api")).unwrap();

        let service = service();
        service
            .create_space(CreateSpaceInput {
                name: "kazomi".into(),
                root: root.path().to_string_lossy().into_owned(),
                agent: "/bin/cat".into(),
                account: "personal".into(),
                folders: None,
                accounts: None,
                color: None,
            })
            .unwrap();
        let shells = |service: &WorkspaceService| service.summaries()[0].shells.clone();

        service
            .open_shell("kazomi", "shell:a", "api", Some("phone-1".into()))
            .unwrap();
        service.open_shell("kazomi", "shell:b", "", None).unwrap();
        // Asked again for one it has, it keeps it as it is.
        service.open_shell("kazomi", "shell:a", "", None).unwrap();

        let listed = shells(&service);
        assert_eq!(
            listed
                .iter()
                .map(|shell| (shell.id.as_str(), shell.title.as_str()))
                .collect::<Vec<_>>(),
            [("shell:a", "api"), ("shell:b", "root")]
        );
        assert_eq!(listed[0].opened_by.as_deref(), Some("phone-1"));
        assert_eq!(listed[1].opened_by, None);

        service.rename_shell("shell:b", "  server  ");
        service.rename_shell("shell:b", "   ");
        assert_eq!(shells(&service)[1].title, "server");

        service.close_session("shell:a");
        assert_eq!(shells(&service).len(), 1);
        assert!(service.get("shell:a").is_none());

        // A workspace takes its shells with it.
        service.remove_space("kazomi");
        assert!(service.get("shell:b").is_none());
        assert!(service.shell("shell:b").is_none());

        service.dispose();
        crate::home::set_soromi_home(None);
    }

    #[tokio::test]
    #[serial_test::serial]
    async fn a_shell_that_exits_closes_for_everyone() {
        let home = tempfile::tempdir().unwrap();
        crate::home::set_soromi_home(Some(home.path().to_path_buf()));
        let root = tempfile::tempdir().unwrap();

        let service = service();
        service
            .create_space(CreateSpaceInput {
                name: "kazomi".into(),
                root: root.path().to_string_lossy().into_owned(),
                agent: "/bin/cat".into(),
                account: "personal".into(),
                folders: None,
                accounts: None,
                color: None,
            })
            .unwrap();
        service.open_shell("kazomi", "shell:a", "", None).unwrap();
        let mut changes = service.subscribe_changes();

        service.get("shell:a").unwrap().write("exit\n");
        let gone = tokio::time::timeout(Duration::from_secs(10), async {
            while service.shell("shell:a").is_some() {
                let _ = changes.recv().await;
            }
        })
        .await;

        assert!(gone.is_ok(), "the shell was still listed after it exited");
        assert!(service.summaries()[0].shells.is_empty());
        assert!(service.get("shell:a").is_none());

        service.dispose();
        crate::home::set_soromi_home(None);
    }

    #[tokio::test]
    #[serial_test::serial]
    async fn update_space_can_drop_a_folder() {
        let home = tempfile::tempdir().unwrap();
        crate::home::set_soromi_home(Some(home.path().to_path_buf()));

        let root = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(root.path().join("api")).unwrap();
        std::fs::create_dir_all(root.path().join("web")).unwrap();

        let service = service();
        service
            .create_space(CreateSpaceInput {
                name: "kazomi".into(),
                root: root.path().to_string_lossy().into_owned(),
                agent: "/bin/cat".into(),
                account: "personal".into(),
                folders: Some(vec!["api".into(), "web".into()]),
                accounts: None,
                color: None,
            })
            .unwrap();

        let accounts = service.summaries()[0].accounts.clone();
        service
            .update_space(
                "kazomi",
                None,
                accounts,
                vec!["api".into()],
                None,
                None,
                None,
            )
            .unwrap();

        assert_eq!(service.summaries()[0].folders, vec!["api".to_string()]);

        service.dispose();
        crate::home::set_soromi_home(None);
    }

    #[tokio::test]
    #[serial_test::serial]
    async fn a_tab_is_named_by_the_first_prompt_sent_to_it() {
        let home = tempfile::tempdir().unwrap();
        crate::home::set_soromi_home(Some(home.path().to_path_buf()));

        let root = tempfile::tempdir().unwrap();
        let service = service();
        service
            .create_space(CreateSpaceInput {
                name: "space".into(),
                root: root.path().to_string_lossy().into_owned(),
                agent: "bash".into(),
                account: "personal".into(),
                folders: Some(vec![".".into()]),
                accounts: None,
                color: None,
            })
            .unwrap();
        let id = service
            .open_session("space", "bash".into(), None, SessionMode::Terminal)
            .unwrap()
            .id;
        let topic = |service: &WorkspaceService| {
            service.summaries()[0]
                .sessions
                .iter()
                .find(|s| s.id == id)
                .and_then(|s| s.topic.clone())
        };
        assert_eq!(topic(&service), None);

        // A slash command says nothing of what the conversation is about.
        service.note_prompt(&id, "/compact");
        assert_eq!(topic(&service), None);

        service.note_prompt(&id, "  Fix the login\n  redirect on Safari  ");
        assert_eq!(
            topic(&service).as_deref(),
            Some("Fix the login redirect on Safari")
        );
        // Later prompts leave it as it was.
        service.note_prompt(&id, "now the tests");
        assert_eq!(
            topic(&service).as_deref(),
            Some("Fix the login redirect on Safari")
        );

        service.dispose();
    }

    #[tokio::test]
    #[serial_test::serial]
    async fn update_space_can_rename_a_workspace() {
        let home = tempfile::tempdir().unwrap();
        crate::home::set_soromi_home(Some(home.path().to_path_buf()));

        let root = tempfile::tempdir().unwrap();
        let service = service();
        service
            .create_space(CreateSpaceInput {
                name: "before".into(),
                root: root.path().to_string_lossy().into_owned(),
                agent: "bash".into(),
                account: "personal".into(),
                folders: Some(vec![".".into()]),
                accounts: None,
                color: None,
            })
            .unwrap();

        let accounts = service.summaries()[0].accounts.clone();
        let result = service
            .update_space(
                "before",
                Some("after".into()),
                accounts,
                vec![".".into()],
                None,
                None,
                None,
            )
            .unwrap();

        assert_eq!(result.workspace, "after");
        let names: Vec<String> = service.summaries().into_iter().map(|s| s.name).collect();
        assert_eq!(names, vec!["after".to_string()]);

        service.dispose();
        crate::home::set_soromi_home(None);
    }

    #[tokio::test]
    #[serial_test::serial]
    async fn reorder_spaces_reorders_and_persists() {
        let home = tempfile::tempdir().unwrap();
        crate::home::set_soromi_home(Some(home.path().to_path_buf()));
        let root = tempfile::tempdir().unwrap();

        let hub = service();
        for name in ["a", "b", "c"] {
            hub.create_space(CreateSpaceInput {
                name: name.into(),
                root: root.path().to_string_lossy().into_owned(),
                agent: "bash".into(),
                account: "personal".into(),
                folders: Some(vec![".".into()]),
                accounts: None,
                color: None,
            })
            .unwrap();
        }

        let names = |s: &WorkspaceService| -> Vec<String> {
            s.summaries().into_iter().map(|x| x.name).collect()
        };
        assert_eq!(names(&hub), ["a", "b", "c"]);

        // Move "c" to the front; the rest keep their relative order.
        hub.reorder_spaces(&["c".into(), "a".into(), "b".into()]);
        assert_eq!(names(&hub), ["c", "a", "b"]);
        hub.dispose();

        // Persisted: a fresh service restores the new order.
        let restored = service();
        assert_eq!(names(&restored), ["c", "a", "b"]);

        restored.dispose();
        crate::home::set_soromi_home(None);
    }

    #[tokio::test]
    #[serial_test::serial]
    async fn a_pin_keeps_its_place_and_outlives_a_restart() {
        let home = tempfile::tempdir().unwrap();
        crate::home::set_soromi_home(Some(home.path().to_path_buf()));
        let root = tempfile::tempdir().unwrap();

        let hub = service();
        hub.create_space(CreateSpaceInput {
            name: "pins".into(),
            root: root.path().to_string_lossy().into_owned(),
            agent: "bash".into(),
            account: "personal".into(),
            folders: Some(vec![".".into()]),
            accounts: None,
            color: None,
        })
        .unwrap();
        let pinned_of = |s: &WorkspaceService| s.summaries()[0].sessions[0].pinned;
        let id = hub.summaries()[0].sessions[0].id.clone();
        assert_eq!(pinned_of(&hub), None);

        hub.pin_session(&id, true);
        let at = pinned_of(&hub).expect("pinned");
        // Pinning again doesn't move it to the end of the pinned ones.
        {
            let mut metadata = hub.metadata.lock().unwrap();
            metadata[0].1.sessions[0].pinned = Some(at - 100);
        }
        hub.persist();
        hub.pin_session(&id, true);
        assert_eq!(pinned_of(&hub), Some(at - 100));
        hub.dispose();

        let restored = service();
        assert_eq!(pinned_of(&restored), Some(at - 100));
        restored.pin_session(&id, false);
        assert_eq!(pinned_of(&restored), None);
        // An unknown session is ignored.
        restored.pin_session("nope", true);

        restored.dispose();
        crate::home::set_soromi_home(None);
    }

    #[cfg(unix)]
    #[tokio::test]
    #[serial_test::serial]
    async fn a_codex_chat_keeps_its_conversation_across_a_restart() {
        use std::os::unix::fs::PermissionsExt;
        const THREAD: &str = "01a2899b-3369-7513-a9f4-0acc0e5aadb3";

        let home = tempfile::tempdir().unwrap();
        crate::home::set_soromi_home(Some(home.path().to_path_buf()));
        // Codex's own home, so nothing is written to the real one.
        let codex_home = tempfile::tempdir().unwrap();
        // SAFETY: serial test; nothing else reads the environment meanwhile.
        unsafe { std::env::set_var("CODEX_HOME", codex_home.path()) };
        let root = tempfile::tempdir().unwrap();
        let root_path = root.path().to_string_lossy().into_owned();
        // A stand-in `codex` on the agents' PATH: it starts a thread and answers.
        let bin = tempfile::tempdir().unwrap();
        let program = bin.path().join("codex");
        std::fs::write(
            &program,
            format!(
                "#!/bin/sh\necho '{{\"type\":\"thread.started\",\"thread_id\":\"{THREAD}\"}}'\necho '{{\"type\":\"item.completed\",\"item\":{{\"id\":\"i\",\"type\":\"agent_message\",\"text\":\"hello\"}}}}'\necho '{{\"type\":\"turn.completed\"}}'\n"
            ),
        )
        .unwrap();
        std::fs::set_permissions(&program, std::fs::Permissions::from_mode(0o755)).unwrap();
        let path = format!("{}:/usr/bin:/bin", bin.path().display());
        let with_path = || {
            let notifications = Arc::new(NotificationController::new(Arc::new(NoopNotifier)));
            let keep_awake = Arc::new(KeepAwakeController::new(
                Arc::new(NoopKeepAwake),
                KeepAwakeMode::Off,
            ));
            WorkspaceService::new(
                notifications,
                keep_awake,
                Arc::new(NoopSoundPlayer),
                Some(path.clone()),
            )
        };

        let service = with_path();
        service
            .create_space(CreateSpaceInput {
                name: "w".into(),
                root: root_path.clone(),
                agent: "codex".into(),
                account: "personal".into(),
                folders: Some(vec![".".into()]),
                accounts: None,
                color: None,
            })
            .unwrap();
        let tab = service
            .open_session("w", "codex".into(), None, SessionMode::Chat)
            .unwrap()
            .id;
        service.ensure_session(&tab);
        let chat = service.get_chat(&tab).expect("a Codex chat");
        chat.send_turn("hi", &[]).await;
        let saved = |service: &WorkspaceService| {
            service.metadata.lock().unwrap()[0]
                .1
                .sessions
                .iter()
                .find(|spec| spec.id == tab)
                .and_then(|spec| spec.resume_id.clone())
        };
        for _ in 0..50 {
            if saved(&service).is_some() {
                break;
            }
            tokio::time::sleep(std::time::Duration::from_millis(20)).await;
        }
        assert_eq!(saved(&service).as_deref(), Some(THREAD));
        drop(chat);
        service.dispose();

        // Codex's record of the conversation, as it keeps it.
        let day = codex_home.path().join("sessions/2026/12/18");
        std::fs::create_dir_all(&day).unwrap();
        std::fs::write(
            day.join(format!("rollout-2026-12-18T22-42-59-{THREAD}.jsonl")),
            [
                format!(r#"{{"type":"session_meta","payload":{{"id":"{THREAD}","cwd":"{root_path}"}}}}"#),
                r#"{"type":"response_item","payload":{"type":"message","role":"user","content":[{"type":"input_text","text":"hi"}]}}"#.to_string(),
                r#"{"type":"response_item","payload":{"type":"message","role":"assistant","content":[{"type":"output_text","text":"hello"}]}}"#.to_string(),
            ]
            .join("\n"),
        )
        .unwrap();

        // After a restart the tab still names the conversation, and opens with what was said.
        let restored = with_path();
        assert_eq!(saved(&restored).as_deref(), Some(THREAD));
        restored.ensure_session(&tab);
        let chat = restored.get_chat(&tab).expect("the Codex chat again");
        let mut said = Vec::new();
        for _ in 0..50 {
            said = chat
                .chat_log()
                .snapshot()
                .into_iter()
                .filter_map(|event| match event {
                    soromi_protocol::ChatEvent::User { text, .. }
                    | soromi_protocol::ChatEvent::Assistant { text } => Some(text),
                    _ => None,
                })
                .collect();
            if !said.is_empty() {
                break;
            }
            tokio::time::sleep(std::time::Duration::from_millis(20)).await;
        }
        assert_eq!(said, ["hi", "hello"]);
        // Earlier conversations lists it for the workspace's folder.
        let listed = crate::providers::provider("codex")
            .unwrap()
            .conversations(codex_home.path(), &root_path);
        assert_eq!(listed.len(), 1);

        drop(chat);
        restored.dispose();
        // SAFETY: as above.
        unsafe { std::env::remove_var("CODEX_HOME") };
        crate::home::set_soromi_home(None);
    }

    #[cfg(unix)]
    #[tokio::test]
    #[serial_test::serial]
    async fn a_codex_terminal_switched_to_chat_shows_what_was_said() {
        use std::os::unix::fs::PermissionsExt;
        const THREAD: &str = "01a289a2-478d-71e3-a309-993b885435f7";

        let home = tempfile::tempdir().unwrap();
        crate::home::set_soromi_home(Some(home.path().to_path_buf()));
        let codex_home = tempfile::tempdir().unwrap();
        // SAFETY: serial test; nothing else reads the environment meanwhile.
        unsafe { std::env::set_var("CODEX_HOME", codex_home.path()) };
        let root = tempfile::tempdir().unwrap();
        let root_path = root.path().to_string_lossy().into_owned();
        let bin = tempfile::tempdir().unwrap();
        let program = bin.path().join("codex");
        std::fs::write(&program, "#!/bin/sh\nsleep 5\n").unwrap();
        std::fs::set_permissions(&program, std::fs::Permissions::from_mode(0o755)).unwrap();
        let day = codex_home.path().join("sessions/2026/12/18");
        std::fs::create_dir_all(&day).unwrap();
        std::fs::write(
            day.join(format!("rollout-2026-12-18T22-50-43-{THREAD}.jsonl")),
            [
                format!(r#"{{"type":"session_meta","payload":{{"id":"{THREAD}","cwd":"{root_path}"}}}}"#),
                r#"{"type":"response_item","payload":{"type":"message","role":"user","content":[{"type":"input_text","text":"check the design"}]}}"#.to_string(),
                r#"{"type":"response_item","payload":{"type":"message","role":"assistant","content":[{"type":"output_text","text":"done"}]}}"#.to_string(),
            ]
            .join("\n"),
        )
        .unwrap();
        let notifications = Arc::new(NotificationController::new(Arc::new(NoopNotifier)));
        let keep_awake = Arc::new(KeepAwakeController::new(
            Arc::new(NoopKeepAwake),
            KeepAwakeMode::Off,
        ));
        let service = WorkspaceService::new(
            notifications,
            keep_awake,
            Arc::new(NoopSoundPlayer),
            Some(format!("{}:/usr/bin:/bin", bin.path().display())),
        );
        service
            .create_space(CreateSpaceInput {
                name: "w".into(),
                root: root_path,
                agent: "codex".into(),
                account: "personal".into(),
                folders: Some(vec![".".into()]),
                accounts: None,
                color: None,
            })
            .unwrap();
        let tab = service
            .open_session("w", "codex".into(), None, SessionMode::Terminal)
            .unwrap()
            .id;
        service.set_resume_id(&tab, THREAD.into());
        service.ensure_session(&tab);

        let mut resets = service.subscribe_resets();
        service.switch_mode(&tab, SessionMode::Chat);
        // Whoever shows the tab is told to attach to the chat that took the terminal's place.
        assert_eq!(resets.try_recv().ok().as_deref(), Some(tab.as_str()));
        let chat = service.get_chat(&tab).expect("now a chat");
        let mut said = Vec::new();
        for _ in 0..100 {
            said = chat
                .chat_log()
                .snapshot()
                .into_iter()
                .filter_map(|event| match event {
                    soromi_protocol::ChatEvent::User { text, .. }
                    | soromi_protocol::ChatEvent::Assistant { text } => Some(text),
                    _ => None,
                })
                .collect();
            if !said.is_empty() {
                break;
            }
            tokio::time::sleep(std::time::Duration::from_millis(20)).await;
        }
        assert_eq!(said, ["check the design", "done"]);

        drop(chat);
        service.dispose();
        // SAFETY: as above.
        unsafe { std::env::remove_var("CODEX_HOME") };
        crate::home::set_soromi_home(None);
    }

    #[tokio::test]
    #[serial_test::serial]
    async fn set_resume_id_persists_for_the_tab() {
        let home = tempfile::tempdir().unwrap();
        crate::home::set_soromi_home(Some(home.path().to_path_buf()));
        let root = tempfile::tempdir().unwrap();

        let service = service();
        service
            .create_space(CreateSpaceInput {
                name: "kazomi".into(),
                root: root.path().to_string_lossy().into_owned(),
                agent: "/bin/cat".into(),
                account: "personal".into(),
                folders: None,
                accounts: None,
                color: None,
            })
            .unwrap();
        let session = service.summaries()[0].sessions[0].id.clone();

        service.set_resume_id(&session, "conv-123".into());

        // It is persisted against that tab, so a restart could resume it.
        let spaces = crate::workspaces::space_store::load_spaces();
        let stored = &spaces[0].sessions[0];
        assert_eq!(stored.id, session);
        assert_eq!(stored.resume_id.as_deref(), Some("conv-123"));

        service.dispose();
        crate::home::set_soromi_home(None);
    }

    #[tokio::test]
    #[serial_test::serial]
    async fn opens_closes_and_restores_sessions() {
        let home = tempfile::tempdir().unwrap();
        crate::home::set_soromi_home(Some(home.path().to_path_buf()));
        let root = tempfile::tempdir().unwrap();

        let hub = service();
        hub.create_space(CreateSpaceInput {
            name: "kazomi".into(),
            root: root.path().to_string_lossy().into_owned(),
            agent: "/bin/cat".into(),
            account: "personal".into(),
            folders: None,
            accounts: None,
            color: None,
        })
        .unwrap();

        // A second tab, same agent, no explicit account (resolves the existing binding).
        hub.open_session("kazomi", "/bin/cat".into(), None, SessionMode::Terminal)
            .unwrap();
        assert_eq!(hub.summaries()[0].sessions.len(), 2);
        hub.dispose();

        // Persisted, so a fresh service restores both tabs.
        let restored = service();
        assert_eq!(restored.summaries()[0].sessions.len(), 2);

        let first = restored.summaries()[0].sessions[0].id.clone();
        restored.close_session(&first);
        assert_eq!(restored.summaries()[0].sessions.len(), 1);

        restored.dispose();
        crate::home::set_soromi_home(None);
    }

    #[tokio::test]
    #[serial_test::serial]
    async fn restored_tabs_spawn_lazily_on_first_attach() {
        let home = tempfile::tempdir().unwrap();
        crate::home::set_soromi_home(Some(home.path().to_path_buf()));
        let root = tempfile::tempdir().unwrap();

        let hub = service();
        hub.create_space(CreateSpaceInput {
            name: "kazomi".into(),
            root: root.path().to_string_lossy().into_owned(),
            agent: "/bin/cat".into(),
            account: "personal".into(),
            folders: None,
            accounts: None,
            color: None,
        })
        .unwrap();
        let session = hub.summaries()[0].sessions[0].id.clone();
        hub.dispose();

        // A fresh service restores the tab (it shows in the sidebar) but does NOT spawn its process.
        let restored = service();
        assert_eq!(restored.summaries()[0].sessions.len(), 1);
        assert!(restored.get(&session).is_none(), "restore must not spawn");

        // The first attach (via ensure_session) spawns the backend; a second call is a no-op.
        restored.ensure_session(&session);
        assert!(restored.get(&session).is_some(), "attach must spawn");
        restored.ensure_session(&session);
        assert!(restored.get(&session).is_some());

        restored.dispose();
        crate::home::set_soromi_home(None);
    }

    #[tokio::test]
    #[serial_test::serial]
    async fn set_session_agent_rebinds_the_tab_and_records_the_binding() {
        let home = tempfile::tempdir().unwrap();
        crate::home::set_soromi_home(Some(home.path().to_path_buf()));
        let root = tempfile::tempdir().unwrap();

        let hub = service();
        hub.create_space(CreateSpaceInput {
            name: "kazomi".into(),
            root: root.path().to_string_lossy().into_owned(),
            agent: "/bin/cat".into(),
            account: "personal".into(),
            folders: None,
            accounts: None,
            color: None,
        })
        .unwrap();
        let session = hub.summaries()[0].sessions[0].id.clone();

        // Switch the tab to a different agent on a different account.
        hub.set_session_agent(&session, "/bin/echo".into(), Some("work".into()));

        let summary = &hub.summaries()[0];
        let spec = summary.sessions.iter().find(|s| s.id == session).unwrap();
        assert_eq!(spec.agent, "/bin/echo");
        // The account resolves via the new binding the switch recorded on the workspace.
        assert_eq!(spec.account, "work");
        assert!(
            summary
                .accounts
                .iter()
                .any(|a| a.agent == "/bin/echo" && a.id == "work")
        );

        hub.dispose();
        crate::home::set_soromi_home(None);
    }

    #[tokio::test]
    #[serial_test::serial]
    async fn a_tab_runs_under_whichever_of_its_agents_accounts_it_picks() {
        let home = tempfile::tempdir().unwrap();
        crate::home::set_soromi_home(Some(home.path().to_path_buf()));
        let root = tempfile::tempdir().unwrap();
        let account = |hub: &WorkspaceService, id: &str| {
            let summary = &hub.summaries()[0];
            summary
                .sessions
                .iter()
                .find(|s| s.id == id)
                .unwrap()
                .account
                .clone()
        };

        let hub = service();
        hub.create_space(CreateSpaceInput {
            name: "kazomi".into(),
            root: root.path().to_string_lossy().into_owned(),
            agent: "/bin/cat".into(),
            account: "personal".into(),
            folders: None,
            accounts: None,
            color: None,
        })
        .unwrap();
        // The workspace binds two accounts to the agent: the first is what tabs follow.
        let bindings = vec![
            AgentAccount {
                id: "personal".into(),
                agent: "/bin/cat".into(),
            },
            AgentAccount {
                id: "work".into(),
                agent: "/bin/cat".into(),
            },
        ];
        hub.update_space(
            "kazomi",
            None,
            bindings.clone(),
            Vec::new(),
            None,
            None,
            None,
        )
        .unwrap();
        let first = hub.summaries()[0].sessions[0].id.clone();
        assert_eq!(account(&hub, &first), "personal");

        // A new tab can start under the other one.
        let second = hub
            .open_session(
                "kazomi",
                "/bin/cat".into(),
                Some("work".into()),
                SessionMode::Terminal,
            )
            .unwrap();
        assert_eq!(second.account, "work");
        assert_eq!(account(&hub, &second.id), "work");

        // And a tab can move to it, and back.
        hub.set_session_agent(&first, "/bin/cat".into(), Some("work".into()));
        assert_eq!(account(&hub, &first), "work");
        hub.set_session_agent(&first, "/bin/cat".into(), Some("personal".into()));
        assert_eq!(account(&hub, &first), "personal");

        // Unbinding the account sends the tabs on it back to the workspace's first.
        hub.update_space(
            "kazomi",
            None,
            bindings[..1].to_vec(),
            Vec::new(),
            None,
            None,
            None,
        )
        .unwrap();
        assert_eq!(account(&hub, &second.id), "personal");

        hub.dispose();
        crate::home::set_soromi_home(None);
    }

    #[tokio::test]
    #[serial_test::serial]
    async fn migrates_legacy_single_agent_space() {
        let home = tempfile::tempdir().unwrap();
        crate::home::set_soromi_home(Some(home.path().to_path_buf()));
        let root = tempfile::tempdir().unwrap();
        let legacy = format!(
            r#"[{{"name":"kazomi","folders":["."],"agent":"/bin/cat","account":"personal","root":"{}"}}]"#,
            root.path().to_string_lossy()
        );
        std::fs::write(home.path().join("spaces.json"), legacy).unwrap();

        let service = service();
        let summaries = service.summaries();
        assert_eq!(summaries[0].accounts.len(), 1);
        assert_eq!(summaries[0].accounts[0].id, "personal");
        assert_eq!(summaries[0].accounts[0].agent, "/bin/cat");
        assert_eq!(summaries[0].sessions.len(), 1);
        assert_eq!(summaries[0].sessions[0].agent, "/bin/cat");

        service.dispose();
        crate::home::set_soromi_home(None);
    }

    #[test]
    fn session_dirs_runs_at_the_picked_folders_not_the_root() {
        // Whole folder: run at the root, no extra dirs.
        assert_eq!(
            session_dirs("/a", &[".".into()]),
            ("/a".to_string(), Vec::<String>::new())
        );
        // Several folders: cwd is the first, the rest are extra working dirs (absolute).
        assert_eq!(
            session_dirs("/a", &["api".into(), "web".into()]),
            ("/a/api".to_string(), vec!["/a/web".to_string()])
        );
    }

    #[test]
    fn existing_folders_drops_missing_and_falls_back_to_dot() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(dir.path().join("api")).unwrap();
        let root = dir.path().to_string_lossy().into_owned();

        assert_eq!(
            existing_folders(&root, &["api".into(), "gone".into()]),
            vec!["api".to_string()]
        );
        assert_eq!(
            existing_folders(&root, &["gone".into()]),
            vec![".".to_string()]
        );
        assert_eq!(
            existing_folders(&root, &[".".into()]),
            vec![".".to_string()]
        );
    }

    #[test]
    fn listing_dir_picks_the_directory_to_watch() {
        // Whole-root space: the empty listing reads the root itself.
        assert_eq!(
            listing_dir("/w", &[".".into()], ""),
            Some(PathBuf::from("/w"))
        );
        // A subpath reads that directory.
        assert_eq!(
            listing_dir("/w", &[".".into()], "src"),
            Some(PathBuf::from("/w/src"))
        );
        assert_eq!(
            listing_dir("/w", &["api".into(), "web".into()], "api/src"),
            Some(PathBuf::from("/w/api/src"))
        );
        // Multi-folder root listing is just the declared folders, not one on-disk dir.
        assert_eq!(listing_dir("/w", &["api".into(), "web".into()], ""), None);
        // Escapes are rejected (never watched).
        assert_eq!(listing_dir("/w", &[".".into()], "../etc"), None);
    }

    #[tokio::test]
    #[serial_test::serial]
    async fn rejects_a_missing_root() {
        let home = tempfile::tempdir().unwrap();
        crate::home::set_soromi_home(Some(home.path().to_path_buf()));
        let service = service();
        let result = service.create_space(CreateSpaceInput {
            name: "x".into(),
            root: "/no/such/folder".into(),
            agent: "/bin/cat".into(),
            account: "personal".into(),
            folders: None,
            accounts: None,
            color: None,
        });
        assert!(result.is_err());
        crate::home::set_soromi_home(None);
    }

    /// A stand-in for Claude's headless chat: each message it is sent is a turn of `secs` that
    /// ends with a `result`, as Claude's do.
    fn chat_taking(service: &WorkspaceService, id: &str, secs: &str) -> Arc<ChatSession> {
        let provider = crate::providers::provider("claude").expect("claude provider");
        let script = format!(
            r#"while IFS= read -r line; do case "$line" in *'"type":"user"'*) sleep {secs}; printf '%s\n' '{{"type":"result","subtype":"success"}}';; esac; done"#
        );
        let chat = service
            .manager
            .ensure_chat(id, || {
                Ok(ChatSession::StreamJson(StreamJsonSession::spawn(
                    provider,
                    "/bin/sh",
                    &["-c".to_string(), script],
                    ".",
                    None,
                    Vec::new(),
                    PermissionMode::Default,
                )?))
            })
            .unwrap();
        service.watch_chat("kazomi", id, &chat);
        chat
    }

    fn prompts(chat: &ChatSession) -> Vec<String> {
        chat.chat_log()
            .snapshot()
            .into_iter()
            .filter_map(|event| match event {
                soromi_protocol::ChatEvent::User { text, .. } => Some(text),
                _ => None,
            })
            .collect()
    }

    async fn until(what: impl Fn() -> bool) {
        let deadline = Instant::now() + Duration::from_secs(10);
        while !what() {
            assert!(Instant::now() < deadline, "timed out");
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
    }

    #[tokio::test]
    #[serial_test::serial]
    async fn queued_messages_go_out_one_turn_at_a_time_after_the_running_one() {
        let home = tempfile::tempdir().unwrap();
        crate::home::set_soromi_home(Some(home.path().to_path_buf()));
        let service = service();
        let chat = chat_taking(&service, "s1", "0.3");
        let queued = |service: &WorkspaceService| -> Vec<String> {
            let (turns, _) = service.queues.lock().unwrap().summary("s1");
            turns.into_iter().map(|turn| turn.text).collect()
        };

        chat.send_turn("first", &[]).await;
        service.queue_turn("s1", "second".into(), Vec::new());
        service.queue_turn("s1", "third".into(), Vec::new());
        assert_eq!(queued(&service), ["second", "third"]);
        // Held back while the first turn runs.
        assert_eq!(prompts(&chat), ["first"]);

        until(|| prompts(&chat).len() == 3).await;
        assert_eq!(prompts(&chat), ["first", "second", "third"]);
        assert!(queued(&service).is_empty());

        // With the agent idle, a queued message goes at once.
        until(|| chat.status() == Status::Idle).await;
        service.queue_turn("s1", "fourth".into(), Vec::new());
        until(|| prompts(&chat).len() == 4).await;

        service.dispose();
        crate::home::set_soromi_home(None);
    }

    #[tokio::test]
    #[serial_test::serial]
    async fn a_stopped_turn_holds_the_queue_and_one_can_be_sent_or_dropped_by_hand() {
        let home = tempfile::tempdir().unwrap();
        crate::home::set_soromi_home(Some(home.path().to_path_buf()));
        let service = service();
        let chat = chat_taking(&service, "s1", "0.3");

        chat.send_turn("first", &[]).await;
        service.queue_turn("s1", "second".into(), Vec::new());
        service.queue_turn("s1", "third".into(), Vec::new());
        service.pause_queue("s1");
        chat.interrupt().await;
        // The stop settles the chat, and the turn's own result follows: nothing goes out.
        tokio::time::sleep(QUEUE_SETTLE + Duration::from_millis(700)).await;
        assert_eq!(prompts(&chat), ["first"]);
        let (turns, paused) = service.queues.lock().unwrap().summary("s1");
        assert!(paused);

        service.unqueue_turn("s1", &turns[1].id, false);
        service.unqueue_turn("s1", &turns[0].id, true);
        until(|| prompts(&chat).len() == 2).await;
        assert_eq!(prompts(&chat), ["first", "second"]);
        assert_eq!(
            service.queues.lock().unwrap().summary("s1"),
            (Vec::new(), false)
        );

        service.dispose();
        crate::home::set_soromi_home(None);
    }

    #[tokio::test]
    #[serial_test::serial]
    async fn a_tab_moved_to_another_account_of_its_agent_carries_its_conversation() {
        use std::os::unix::fs::PermissionsExt;

        let home = tempfile::tempdir().unwrap();
        crate::home::set_soromi_home(Some(home.path().to_path_buf()));
        let root = tempfile::tempdir().unwrap();
        let root_text = root
            .path()
            .canonicalize()
            .unwrap()
            .to_string_lossy()
            .into_owned();
        let project = |config: &Path| {
            config.join("projects").join(
                root_text
                    .chars()
                    .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
                    .collect::<String>(),
            )
        };
        // Two accounts, each with its own Claude login.
        let personal = tempfile::tempdir().unwrap();
        let work = tempfile::tempdir().unwrap();
        for (name, config) in [("personal", personal.path()), ("work", work.path())] {
            let dir = home.path().join("accounts").join(name);
            std::fs::create_dir_all(&dir).unwrap();
            std::fs::write(
                dir.join("profile.json"),
                format!(
                    r#"{{"name":"{name}","providers":{{"claude":{{"configDir":"{}"}}}}}}"#,
                    config.display()
                ),
            )
            .unwrap();
        }
        // A stand-in for `claude`, which notes how it was started.
        let bin = tempfile::tempdir().unwrap();
        let agent = bin.path().join("claude");
        std::fs::write(
            &agent,
            format!(
                "#!/bin/sh\necho \"$@\" > {}/args\nexec cat >/dev/null\n",
                bin.path().display()
            ),
        )
        .unwrap();
        std::fs::set_permissions(&agent, std::fs::Permissions::from_mode(0o755)).unwrap();
        let agent = agent.to_string_lossy().into_owned();
        let args = bin.path().join("args");
        let started_with = |what: &'static str| {
            let args = args.clone();
            move || std::fs::read_to_string(&args).is_ok_and(|text| text.contains(what))
        };

        // The conversation so far, under the first account, as far as it got before its limit.
        let had = project(personal.path());
        std::fs::create_dir_all(had.join("c2/subagents")).unwrap();
        let said = concat!(
            r#"{"type":"user","message":{"role":"user","content":"Fix the login bug"}}"#,
            "\n"
        );
        std::fs::write(had.join("c2.jsonl"), said).unwrap();
        std::fs::write(had.join("c2/subagents/agent-a1.jsonl"), "{}\n").unwrap();

        let tab = |id: &str, resume: Option<&str>| SessionSpec {
            account: None,
            id: id.into(),
            agent: agent.clone(),
            title: None,
            resume_id: resume.map(Into::into),
            mode: SessionMode::Chat,
            permission_mode: PermissionMode::default(),
            model: Some("sonnet".into()),
            effort: None,
            pinned: None,
        };
        let service = service();
        service.register_space(PersistedSpace {
            name: "kazomi".into(),
            folders: vec![".".into()],
            root: root_text.clone(),
            accounts: ["personal", "work"]
                .map(|id| AgentAccount {
                    id: id.into(),
                    agent: agent.clone(),
                })
                .to_vec(),
            sessions: vec![tab("tab-1", Some("c2")), tab("tab-2", Some("gone"))],
            instructions: None,
            color: None,
            agent: None,
            account: None,
        });

        // Moved to the other account, the tab picks the conversation up there, model and all.
        let _ = std::fs::remove_file(&args);
        service.set_session_agent("tab-1", agent.clone(), Some("work".into()));
        until(started_with("--resume c2")).await;
        let has = project(work.path());
        assert_eq!(std::fs::read_to_string(has.join("c2.jsonl")).unwrap(), said);
        assert!(has.join("c2/subagents/agent-a1.jsonl").is_file());
        assert!(std::fs::read_to_string(&args).unwrap().contains("sonnet"));
        let summary = service.summaries()[0]
            .sessions
            .iter()
            .find(|s| s.id == "tab-1")
            .cloned()
            .unwrap();
        assert_eq!(summary.account, "work");

        // One whose conversation isn't there to take starts a new one, under its own id.
        let _ = std::fs::remove_file(&args);
        service.set_session_agent("tab-2", agent.clone(), Some("work".into()));
        until(started_with("--session-id tab-2")).await;

        service.dispose();
        crate::home::set_soromi_home(None);
    }

    #[tokio::test]
    #[serial_test::serial]
    async fn a_chat_tab_gets_the_artifact_tools_unless_its_account_turns_them_off() {
        use std::os::unix::fs::PermissionsExt;

        let home = tempfile::tempdir().unwrap();
        crate::home::set_soromi_home(Some(home.path().to_path_buf()));
        let root = tempfile::tempdir().unwrap();
        let root_text = root
            .path()
            .canonicalize()
            .unwrap()
            .to_string_lossy()
            .into_owned();
        let configs = tempfile::tempdir().unwrap();
        // One account leaves it to Soromi; the other turned the Artifact tools off in its own env.
        for (name, env) in [
            ("personal", ""),
            ("work", r#","env":{"CLAUDE_CODE_ARTIFACT":"0"}"#),
        ] {
            let dir = home.path().join("accounts").join(name);
            std::fs::create_dir_all(&dir).unwrap();
            std::fs::write(
                dir.join("profile.json"),
                format!(
                    r#"{{"name":"{name}","providers":{{"claude":{{"configDir":"{}"{env}}}}}}}"#,
                    configs.path().join(name).display()
                ),
            )
            .unwrap();
        }
        // A stand-in for `claude`, which notes what it was started with.
        let bin = tempfile::tempdir().unwrap();
        let agent = bin.path().join("claude");
        std::fs::write(
            &agent,
            format!(
                "#!/bin/sh\necho \"$SOROMI_SESSION=${{CLAUDE_CODE_ARTIFACT-unset}}\" >> {}/started\nexec cat >/dev/null\n",
                bin.path().display()
            ),
        )
        .unwrap();
        std::fs::set_permissions(&agent, std::fs::Permissions::from_mode(0o755)).unwrap();
        let agent = agent.to_string_lossy().into_owned();
        let tab = |id: &str, account: Option<&str>| SessionSpec {
            account: account.map(Into::into),
            id: id.into(),
            agent: agent.clone(),
            title: None,
            resume_id: None,
            mode: SessionMode::Chat,
            permission_mode: PermissionMode::default(),
            model: None,
            effort: None,
            pinned: None,
        };

        let service = service();
        service.register_space(PersistedSpace {
            name: "kazomi".into(),
            folders: vec![".".into()],
            root: root_text,
            accounts: ["personal", "work"]
                .map(|id| AgentAccount {
                    id: id.into(),
                    agent: agent.clone(),
                })
                .to_vec(),
            sessions: vec![tab("mine", None), tab("theirs", Some("work"))],
            instructions: None,
            color: None,
            agent: None,
            account: None,
        });

        // Started when a viewport first opens each, as tabs restored with the daemon are.
        service.ensure_session("mine");
        service.ensure_session("theirs");
        let started = bin.path().join("started");
        let lines = || std::fs::read_to_string(&started).unwrap_or_default();
        until(|| lines().lines().count() == 2).await;
        assert!(lines().contains("mine=1"), "{}", lines());
        assert!(lines().contains("theirs=0"), "{}", lines());

        service.dispose();
        crate::home::set_soromi_home(None);
    }

    #[tokio::test]
    #[serial_test::serial]
    async fn earlier_conversations_are_listed_searched_and_resumed_as_a_tab() {
        let home = tempfile::tempdir().unwrap();
        crate::home::set_soromi_home(Some(home.path().to_path_buf()));
        let root = tempfile::tempdir().unwrap();
        let root_path = root.path().canonicalize().unwrap();
        let root_text = root_path.to_string_lossy().into_owned();
        // The account's own Claude login, kept apart from this machine's.
        let config = tempfile::tempdir().unwrap();
        let accounts = home.path().join("accounts/personal");
        std::fs::create_dir_all(&accounts).unwrap();
        std::fs::write(
            accounts.join("profile.json"),
            format!(
                r#"{{"name":"personal","providers":{{"claude":{{"configDir":"{}"}}}}}}"#,
                config.path().display()
            ),
        )
        .unwrap();
        // A stand-in for `claude`, which notes how it was started.
        let bin = tempfile::tempdir().unwrap();
        let agent = bin.path().join("claude");
        std::fs::write(
            &agent,
            format!(
                "#!/bin/sh\necho \"$@\" > {}/args\nexec cat >/dev/null\n",
                bin.path().display()
            ),
        )
        .unwrap();
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&agent, std::fs::Permissions::from_mode(0o755)).unwrap();
        let agent = agent.to_string_lossy().into_owned();

        let project = config.path().join("projects").join(
            root_text
                .chars()
                .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
                .collect::<String>(),
        );
        std::fs::create_dir_all(&project).unwrap();
        let prompt = |text: &str| {
            format!(r#"{{"type":"user","message":{{"role":"user","content":"{text}"}}}}"#)
        };
        std::fs::write(project.join("c1.jsonl"), prompt("Fix the login bug") + "\n").unwrap();
        std::thread::sleep(Duration::from_millis(20));
        std::fs::write(project.join("c2.jsonl"), prompt("Write the docs") + "\n").unwrap();

        let service = service();
        service.register_space(PersistedSpace {
            name: "kazomi".into(),
            folders: vec![".".into()],
            root: root_text.clone(),
            accounts: vec![AgentAccount {
                id: "personal".into(),
                agent: agent.clone(),
            }],
            sessions: vec![SessionSpec {
                account: None,
                id: "tab-1".into(),
                agent: agent.clone(),
                title: None,
                resume_id: Some("c2".into()),
                mode: SessionMode::Chat,
                permission_mode: PermissionMode::default(),
                model: None,
                effort: None,
                pinned: None,
            }],
            instructions: None,
            color: None,
            agent: None,
            account: None,
        });

        // Newest first; the one a tab shows says which.
        let listed = service.conversations("kazomi", None);
        let ids: Vec<&str> = listed.iter().map(|one| one.id.as_str()).collect();
        assert_eq!(ids, ["c2", "c1"]);
        assert_eq!(listed[0].session.as_deref(), Some("tab-1"));
        assert_eq!(listed[1].title, "Fix the login bug");
        assert_eq!(listed[1].account, "personal");
        let found = service.conversations("kazomi", Some("LOGIN"));
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].id, "c1");
        assert!(service.conversations("kazomi", Some("nowhere")).is_empty());

        let tab = service
            .resume_conversation(
                "kazomi",
                "c1",
                agent.clone(),
                "personal".into(),
                SessionMode::Chat,
            )
            .unwrap();
        assert_eq!(tab.title.as_deref(), Some("Fix the login bug"));
        assert_eq!(tab.mode, SessionMode::Chat);
        // The agent is started on that conversation.
        let args = bin.path().join("args");
        until(|| std::fs::read_to_string(&args).is_ok_and(|text| text.contains("--resume c1")))
            .await;
        // Asked again, it is the same tab.
        let again = service
            .resume_conversation(
                "kazomi",
                "c1",
                agent.clone(),
                "personal".into(),
                SessionMode::Chat,
            )
            .unwrap();
        assert_eq!(again.id, tab.id);
        assert!(
            service
                .resume_conversation("kazomi", "c1", agent, "work".into(), SessionMode::Chat)
                .is_ok(),
            "a conversation a tab shows is that tab, whoever asks"
        );

        service.dispose();
        crate::home::set_soromi_home(None);
    }

    #[tokio::test]
    #[serial_test::serial]
    async fn a_space_is_made_with_every_agent_chosen_and_its_color() {
        let home = tempfile::tempdir().unwrap();
        crate::home::set_soromi_home(Some(home.path().to_path_buf()));
        let root = tempfile::tempdir().unwrap();
        let service = service();
        let login = |id: &str, agent: &str| AgentAccount {
            id: id.into(),
            agent: agent.into(),
        };
        let input = |name: &str, color: &str| CreateSpaceInput {
            name: name.into(),
            root: root.path().to_string_lossy().into_owned(),
            agent: "/bin/cat".into(),
            account: "personal".into(),
            folders: None,
            accounts: Some(vec![login("work", "codex"), login("personal", "/bin/cat")]),
            color: Some(color.into()),
        };
        service.create_space(input("both", "#6B93D6")).unwrap();
        let summary = service.summaries().remove(0);
        // Its first tab's agent leads, each login is there once, and one tab is open.
        assert_eq!(
            summary.accounts,
            [login("personal", "/bin/cat"), login("work", "codex")]
        );
        assert_eq!(summary.sessions.len(), 1);
        assert_eq!(summary.color.as_deref(), Some("#6b93d6"));
        assert!(service.create_space(input("bad", "red")).is_err());
        assert_eq!(service.summaries().len(), 1);

        service.dispose();
        crate::home::set_soromi_home(None);
    }

    #[tokio::test]
    #[serial_test::serial]
    async fn usage_is_told_for_every_login_signed_in_or_not() {
        let home = tempfile::tempdir().unwrap();
        crate::home::set_soromi_home(Some(home.path().to_path_buf()));
        let service = service();
        let login = |id: &str, agent: &str| AgentAccount {
            id: id.into(),
            agent: agent.into(),
        };
        for (name, agent) in [("out", "codex"), ("in", "grok")] {
            let dir = home.path().join(name);
            std::fs::create_dir_all(&dir).unwrap();
            let config = serde_json::json!({ "configDir": dir });
            let profile = serde_json::json!({ "name": name, "providers": { agent: config } });
            let profile = serde_json::from_value(profile).unwrap();
            crate::accounts::store::FileAccountManager
                .save(&profile)
                .unwrap();
        }
        std::fs::write(home.path().join("in/auth.json"), "{}").unwrap();

        let asked = [
            login("out", "codex"),
            login("in", "grok"),
            login("x", "nope"),
        ];
        let told = service.login_usage(&asked, false).await;
        let seen: Vec<_> = told
            .iter()
            .map(|one| (one.account.as_str(), one.signed_in, one.usage.is_some()))
            .collect();
        assert_eq!(
            seen,
            [
                ("out", false, false),
                ("in", true, false),
                ("x", false, false)
            ]
        );

        service.dispose();
        crate::home::set_soromi_home(None);
    }
}
