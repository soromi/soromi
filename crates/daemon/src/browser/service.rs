//! A computer's Browser tabs: the list every viewport shows, and the pages behind them. A tab is
//! only an address until someone watches it; then the browser starts if it has to, and the page
//! with it. A page nobody has watched for a while closes, and the browser with the last one, so
//! neither costs anything sitting unused. Not persisted: tabs end with the daemon, as shells do.

use std::future::Future;
use std::path::PathBuf;
use std::pin::Pin;
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, Weak};
use std::time::Duration;

use soromi_protocol::{BrowserAction, BrowserInput, BrowserTab};
use tokio::sync::{Mutex as AsyncMutex, broadcast};
use tokio::task::AbortHandle;

use super::address;
use super::engine::Engine;
use super::page::{Page, Viewport};

/// How long a page nobody watches stays open. A phone put down for a moment, or switched to another
/// app, comes back to the page as it left it, form and all.
const PAGE_GRACE: Duration = Duration::from_secs(10 * 60);

const OFF: &str =
    "The Browser tab is off. Turn it on in the desktop app's Settings, under Browser.";

const NONE_INSTALLED: &str = "No Chromium-based browser found on this computer. Install Google Chrome, Microsoft Edge, Brave or Chromium to use the Browser tab.";

type Launching = Pin<Box<dyn Future<Output = Result<Engine, String>> + Send>>;

/// What the service needs of the computer, which a test stands in for.
pub struct Backend {
    /// Whether the Browser tab is on.
    pub enabled: Box<dyn Fn() -> bool + Send + Sync>,
    /// Starts the browser.
    pub launch: Box<dyn Fn() -> Launching + Send + Sync>,
    pub page_grace: Duration,
}

impl Backend {
    /// The computer's: its settings and the browser they say to use.
    fn standard() -> Self {
        Self {
            enabled: Box::new(crate::config::browser_enabled),
            launch: Box::new(|| {
                Box::pin(async {
                    let status = tokio::task::spawn_blocking(super::status)
                        .await
                        .map_err(|error| error.to_string())?;
                    if status.path.is_none() {
                        return Err(NONE_INSTALLED.to_string());
                    }
                    let path = status.path.filter(|_| status.enabled).ok_or(OFF)?;
                    Engine::launch(&path, &profile_dir()).await
                })
            }),
            page_grace: PAGE_GRACE,
        }
    }
}

/// The browser's own profile, apart from the one its owner uses it with.
fn profile_dir() -> PathBuf {
    crate::home::soromi_home().join("browser").join("profile")
}

struct TabEntry {
    workspace: String,
    tab: BrowserTab,
    live: Arc<LiveTab>,
}

/// What is running behind a tab.
#[derive(Default)]
struct LiveTab {
    page: AsyncMutex<Option<Arc<Page>>>,
    viewers: AtomicUsize,
    /// Moves on each time a viewer comes or goes, so a page's wait to close can tell it is stale.
    visits: AtomicU64,
    /// Copies the page's address and title onto the tab.
    follower: Mutex<Option<AbortHandle>>,
}

pub struct BrowserService {
    tabs: Mutex<Vec<TabEntry>>,
    engine: AsyncMutex<Option<Arc<Engine>>>,
    backend: Backend,
    on_change: Mutex<Option<Arc<dyn Fn() + Send + Sync>>>,
    settings: broadcast::Sender<()>,
}

/// Someone watching a tab's page. The page knows they left when this is dropped.
pub struct Watch {
    pub page: Arc<Page>,
    _viewer: Viewer,
}

struct Viewer {
    service: Weak<BrowserService>,
    tab: String,
}

impl Drop for Viewer {
    fn drop(&mut self) {
        let Some(service) = self.service.upgrade() else {
            return;
        };
        let tab = self.tab.clone();
        if let Ok(runtime) = tokio::runtime::Handle::try_current() {
            runtime.spawn(async move { service.viewer_left(&tab).await });
        }
    }
}

impl BrowserService {
    pub fn standard() -> Arc<Self> {
        Self::with_backend(Backend::standard())
    }

    pub fn with_backend(backend: Backend) -> Arc<Self> {
        Arc::new(Self {
            tabs: Mutex::new(Vec::new()),
            engine: AsyncMutex::new(None),
            backend,
            on_change: Mutex::new(None),
            settings: broadcast::channel(8).0,
        })
    }

    /// What to call when the tabs change, for every viewport to be told.
    pub fn set_on_change(&self, on_change: Arc<dyn Fn() + Send + Sync>) {
        *self.on_change.lock().unwrap() = Some(on_change);
    }

    fn changed(&self) {
        let on_change = self.on_change.lock().unwrap().clone();
        if let Some(on_change) = on_change {
            on_change();
        }
    }

    /// Fires when the settings changed, for every viewport to be told where the tab stands.
    pub fn subscribe_settings(&self) -> broadcast::Receiver<()> {
        self.settings.subscribe()
    }

    /// The settings changed: what is running stops, and starts again by them when next watched.
    pub async fn settings_changed(&self) {
        let lives: Vec<Arc<LiveTab>> = {
            let tabs = self.tabs.lock().unwrap();
            tabs.iter().map(|entry| entry.live.clone()).collect()
        };
        for live in lives {
            Self::close_page(&live).await;
        }
        *self.engine.lock().await = None;
        let _ = self.settings.send(());
    }

    /// A workspace's tabs, oldest first.
    pub fn tabs_of(&self, workspace: &str) -> Vec<BrowserTab> {
        self.tabs
            .lock()
            .unwrap()
            .iter()
            .filter(|entry| entry.workspace == workspace)
            .map(|entry| entry.tab.clone())
            .collect()
    }

    /// Opens a tab at an address, completed. A tab that exists already stays as it is.
    pub fn open(
        &self,
        workspace: &str,
        id: &str,
        url: &str,
        opened_by: Option<String>,
    ) -> Result<(), String> {
        if !(self.backend.enabled)() {
            return Err(OFF.to_string());
        }
        let url = address::complete(url)?;
        {
            let mut tabs = self.tabs.lock().unwrap();
            if tabs.iter().any(|entry| entry.tab.id == id) {
                return Ok(());
            }
            tabs.push(TabEntry {
                workspace: workspace.to_string(),
                tab: BrowserTab {
                    id: id.to_string(),
                    url,
                    title: String::new(),
                    opened_by,
                },
                live: Arc::default(),
            });
        }
        self.changed();
        Ok(())
    }

    /// Closes a tab, and its page.
    pub async fn close(&self, id: &str) {
        let removed = {
            let mut tabs = self.tabs.lock().unwrap();
            tabs.iter()
                .position(|entry| entry.tab.id == id)
                .map(|index| tabs.remove(index))
        };
        if let Some(entry) = removed {
            Self::close_page(&entry.live).await;
            self.changed();
            self.stop_if_unused().await;
        }
    }

    /// A workspace is gone, and its tabs with it.
    pub async fn remove_workspace(&self, workspace: &str) {
        let ids: Vec<String> = self
            .tabs_of(workspace)
            .into_iter()
            .map(|tab| tab.id)
            .collect();
        for id in ids {
            self.close(&id).await;
        }
    }

    /// A workspace has a new name.
    pub fn rename_workspace(&self, from: &str, to: &str) {
        for entry in self.tabs.lock().unwrap().iter_mut() {
            if entry.workspace == from {
                entry.workspace = to.to_string();
            }
        }
    }

    fn live(&self, id: &str) -> Option<Arc<LiveTab>> {
        self.tabs
            .lock()
            .unwrap()
            .iter()
            .find(|entry| entry.tab.id == id)
            .map(|entry| entry.live.clone())
    }

    fn url_of(&self, id: &str) -> Option<String> {
        self.tabs
            .lock()
            .unwrap()
            .iter()
            .find(|entry| entry.tab.id == id)
            .map(|entry| entry.tab.url.clone())
    }

    /// The page behind a tab, if one is running.
    async fn running(&self, id: &str) -> Option<Arc<Page>> {
        let live = self.live(id)?;
        let page = live.page.lock().await;
        page.clone().filter(|page| page.ended().borrow().is_none())
    }

    /// Sends a tab to an address, completed; a page running goes there.
    pub async fn navigate(&self, id: &str, url: &str) -> Result<(), String> {
        let url = address::complete(url)?;
        self.set_tab(id, |tab| tab.url = url.clone());
        match self.running(id).await {
            Some(page) => page.navigate(&url).await,
            None => Ok(()),
        }
    }

    /// A viewport's own view of a tab went somewhere: the tab says so, for the list and for a page
    /// started later. A page running is left where it is. Only a web address is taken.
    pub fn report(&self, id: &str, url: &str, title: &str) {
        if !url.starts_with("http://") && !url.starts_with("https://") {
            return;
        }
        self.set_tab(id, |tab| {
            tab.url = url.to_string();
            tab.title = title.to_string();
        });
    }

    /// Moves a tab's page along its history, or reloads it. Nothing is running: nothing to move.
    pub async fn go(&self, id: &str, action: BrowserAction) -> Result<(), String> {
        match self.running(id).await {
            Some(page) => page.go(action).await,
            None => Ok(()),
        }
    }

    /// Does something to a tab's page, if it is running.
    pub async fn input(&self, id: &str, input: &BrowserInput) -> Result<(), String> {
        match self.running(id).await {
            Some(page) => page.input(input).await,
            None => Ok(()),
        }
    }

    /// Starts watching a tab: its page, started if it has to be, laid out for `viewport`, streaming.
    pub async fn watch(self: &Arc<Self>, id: &str, viewport: Viewport) -> Result<Watch, String> {
        if !(self.backend.enabled)() {
            return Err(OFF.to_string());
        }
        let live = self
            .live(id)
            .ok_or_else(|| "That Browser tab is closed.".to_string())?;
        live.viewers.fetch_add(1, Ordering::SeqCst);
        live.visits.fetch_add(1, Ordering::SeqCst);
        // From here on, leaving (a failure below included) is the viewer's to say.
        let viewer = Viewer {
            service: Arc::downgrade(self),
            tab: id.to_string(),
        };

        let page = self.page_for(id, &live, viewport).await?;
        page.start_stream().await?;
        Ok(Watch {
            page,
            _viewer: viewer,
        })
    }

    async fn page_for(
        self: &Arc<Self>,
        id: &str,
        live: &Arc<LiveTab>,
        viewport: Viewport,
    ) -> Result<Arc<Page>, String> {
        let mut held = live.page.lock().await;
        if let Some(page) = held.as_ref()
            && page.ended().borrow().is_none()
        {
            page.resize(viewport).await?;
            return Ok(page.clone());
        }
        let url = self
            .url_of(id)
            .ok_or_else(|| "That Browser tab is closed.".to_string())?;
        let engine = self.engine().await?;
        let page = Page::open(&engine, &url, viewport).await?;
        *held = Some(page.clone());
        self.follow_page(id, live, &page);
        Ok(page)
    }

    /// The browser, started if it is not running.
    async fn engine(&self) -> Result<Arc<Engine>, String> {
        let mut engine = self.engine.lock().await;
        if let Some(running) = engine.as_ref()
            && !*running.cdp.closed().borrow()
        {
            return Ok(running.clone());
        }
        let started = Arc::new((self.backend.launch)().await?);
        *engine = Some(started.clone());
        Ok(started)
    }

    /// Keeps the tab's address and title what the page says they are.
    fn follow_page(self: &Arc<Self>, id: &str, live: &LiveTab, page: &Page) {
        let mut state = page.state();
        let service = Arc::downgrade(self);
        let id = id.to_string();
        let follower = tokio::spawn(async move {
            while state.changed().await.is_ok() {
                let Some(service) = service.upgrade() else {
                    break;
                };
                let (url, title) = {
                    let now = state.borrow_and_update();
                    (now.url.clone(), now.title.clone())
                };
                service.set_tab(&id, |tab| {
                    tab.url = url;
                    tab.title = title;
                });
            }
        });
        if let Some(old) = live
            .follower
            .lock()
            .unwrap()
            .replace(follower.abort_handle())
        {
            old.abort();
        }
    }

    /// Changes a tab, and says so if that changed anything.
    fn set_tab(&self, id: &str, change: impl FnOnce(&mut BrowserTab)) {
        let changed = {
            let mut tabs = self.tabs.lock().unwrap();
            tabs.iter_mut()
                .find(|entry| entry.tab.id == id)
                .is_some_and(|entry| {
                    let before = entry.tab.clone();
                    change(&mut entry.tab);
                    entry.tab != before
                })
        };
        if changed {
            self.changed();
        }
    }

    /// A viewer left. With none left the stream stops, and after a while the page goes.
    async fn viewer_left(self: &Arc<Self>, id: &str) {
        let Some(live) = self.live(id) else {
            return;
        };
        let visit = live.visits.fetch_add(1, Ordering::SeqCst) + 1;
        if live.viewers.fetch_sub(1, Ordering::SeqCst) != 1 {
            return;
        }
        let page = live.page.lock().await.clone();
        if let Some(page) = &page {
            page.stop_stream().await;
        }

        tokio::time::sleep(self.backend.page_grace).await;
        // Someone came back meanwhile, or the tab has gone.
        if live.viewers.load(Ordering::SeqCst) != 0 || live.visits.load(Ordering::SeqCst) != visit {
            return;
        }
        Self::close_page(&live).await;
        self.stop_if_unused().await;
    }

    async fn close_page(live: &LiveTab) {
        if let Some(old) = live.follower.lock().unwrap().take() {
            old.abort();
        }
        let page = live.page.lock().await.take();
        if let Some(page) = page {
            page.close().await;
        }
    }

    /// With no page left and nobody on the way to one, the browser goes too. A page opening right
    /// now counts: its viewer came first.
    async fn stop_if_unused(&self) {
        let lives: Vec<Arc<LiveTab>> = {
            let tabs = self.tabs.lock().unwrap();
            tabs.iter().map(|entry| entry.live.clone()).collect()
        };
        for live in lives {
            if live.viewers.load(Ordering::SeqCst) != 0 || live.page.lock().await.is_some() {
                return;
            }
        }
        *self.engine.lock().await = None;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    use super::super::test_support::service;
    const PHONE: Viewport = Viewport {
        width: 400,
        height: 800,
        scale: 200,
        mobile: true,
    };
    const LONG: Duration = Duration::from_secs(600);

    #[tokio::test]
    async fn a_tab_is_only_an_address_until_someone_watches_it() {
        let (service, fake, _) = service(LONG);

        service.open("kazomi", "browser:1", "3000", None).unwrap();
        // Opened again, it stays as it was.
        service.open("kazomi", "browser:1", "4000", None).unwrap();

        let tabs = service.tabs_of("kazomi");
        assert_eq!(tabs.len(), 1);
        assert_eq!(tabs[0].url, "http://localhost:3000");
        assert!(service.tabs_of("other").is_empty());
        assert_eq!(fake.launches.load(Ordering::SeqCst), 0);
    }

    #[tokio::test]
    async fn it_is_refused_while_the_feature_is_off() {
        let (service, fake, enabled) = service(LONG);
        enabled.store(false, Ordering::SeqCst);

        assert!(service.open("kazomi", "browser:1", "3000", None).is_err());
        assert!(service.tabs_of("kazomi").is_empty());

        enabled.store(true, Ordering::SeqCst);
        service.open("kazomi", "browser:1", "3000", None).unwrap();
        enabled.store(false, Ordering::SeqCst);
        assert!(service.watch("browser:1", PHONE).await.is_err());
        assert_eq!(fake.launches.load(Ordering::SeqCst), 0);
    }

    #[tokio::test]
    async fn watching_starts_the_page_at_its_address_and_streams_it() {
        let (service, fake, _) = service(LONG);
        service.open("kazomi", "browser:1", "3000", None).unwrap();

        let watch = service.watch("browser:1", PHONE).await.unwrap();

        assert_eq!(fake.launches.load(Ordering::SeqCst), 1);
        assert_eq!(
            fake.called("Page.navigate")[0]["url"],
            "http://localhost:3000"
        );
        let metrics = &fake.called("Emulation.setDeviceMetricsOverride")[0];
        assert_eq!(metrics["width"], 400);
        assert_eq!(metrics["deviceScaleFactor"], 2.0);
        assert_eq!(metrics["mobile"], true);
        let cast = &fake.called("Page.startScreencast")[0];
        assert_eq!(cast["maxWidth"], 800);

        // A frame reaches whoever watches, and is acknowledged to the browser for the next.
        let mut frames = watch.page.frames();
        fake.say(
            "Page.screencastFrame",
            json!({
                "data": "AAAA", "sessionId": 7,
                "metadata": { "deviceWidth": 400.0, "deviceHeight": 800.0 },
            }),
            Some("S1"),
        );
        frames.wait_for(Option::is_some).await.unwrap();
        let frame = frames.borrow().clone().unwrap();
        assert_eq!(frame.data, "AAAA");
        assert_eq!((frame.width, frame.height), (400, 800));
        let ack = fake.until_called("Page.screencastFrameAck").await;
        assert_eq!(ack[0]["sessionId"], 7);
    }

    #[tokio::test]
    async fn the_tab_follows_where_the_page_goes() {
        let (service, fake, _) = service(LONG);
        let changes = Arc::new(AtomicUsize::new(0));
        service.set_on_change(Arc::new({
            let changes = changes.clone();
            move || {
                changes.fetch_add(1, Ordering::SeqCst);
            }
        }));
        service.open("kazomi", "browser:1", "3000", None).unwrap();
        let watch = service.watch("browser:1", PHONE).await.unwrap();

        fake.say(
            "Page.frameNavigated",
            json!({ "frame": { "id": "F1", "url": "http://localhost:3000/login" } }),
            Some("S1"),
        );
        let mut state = watch.page.state();
        state
            .wait_for(|state| state.title == "Log in" && state.can_go_back)
            .await
            .unwrap();
        assert_eq!(state.borrow().url, "http://localhost:3000/login");

        for _ in 0..200 {
            if service.tabs_of("kazomi")[0].title == "Log in" {
                break;
            }
            tokio::time::sleep(Duration::from_millis(5)).await;
        }
        let tab = &service.tabs_of("kazomi")[0];
        assert_eq!(tab.title, "Log in");
        assert_eq!(tab.url, "http://localhost:3000/login");
        assert!(changes.load(Ordering::SeqCst) >= 2);
    }

    #[tokio::test]
    async fn a_second_watcher_shares_the_page_and_its_size_follows_the_last() {
        let (service, fake, _) = service(LONG);
        service.open("kazomi", "browser:1", "3000", None).unwrap();

        let first = service.watch("browser:1", PHONE).await.unwrap();
        let larger = Viewport {
            width: 800,
            ..PHONE
        };
        let second = service.watch("browser:1", larger).await.unwrap();

        assert!(Arc::ptr_eq(&first.page, &second.page));
        assert_eq!(fake.called("Target.createTarget").len(), 1);
        assert_eq!(
            fake.called("Emulation.setDeviceMetricsOverride")[1]["width"],
            800
        );
        // Its stream starts over at the new size.
        assert_eq!(fake.called("Page.startScreencast")[1]["maxWidth"], 1600);
    }

    #[tokio::test]
    async fn with_nobody_watching_the_page_goes_after_a_while_and_the_browser_with_it() {
        let (service, fake, _) = service(Duration::from_millis(40));
        service.open("kazomi", "browser:1", "3000", None).unwrap();

        let watch = service.watch("browser:1", PHONE).await.unwrap();
        drop(watch);
        fake.until_called("Page.stopScreencast").await;
        assert!(fake.called("Target.closeTarget").is_empty());

        fake.until_called("Target.closeTarget").await;
        for _ in 0..200 {
            if service.engine.lock().await.is_none() {
                break;
            }
            tokio::time::sleep(Duration::from_millis(5)).await;
        }
        assert!(service.engine.lock().await.is_none());

        // The tab stays, and comes back at its address when watched again.
        assert_eq!(service.tabs_of("kazomi").len(), 1);
        let _again = service.watch("browser:1", PHONE).await.unwrap();
        assert_eq!(fake.launches.load(Ordering::SeqCst), 2);
    }

    #[tokio::test]
    async fn coming_back_in_time_keeps_the_page() {
        let (service, fake, _) = service(Duration::from_millis(80));
        service.open("kazomi", "browser:1", "3000", None).unwrap();

        let watch = service.watch("browser:1", PHONE).await.unwrap();
        drop(watch);
        fake.until_called("Page.stopScreencast").await;
        let _back = service.watch("browser:1", PHONE).await.unwrap();

        tokio::time::sleep(Duration::from_millis(160)).await;
        assert!(fake.called("Target.closeTarget").is_empty());
        assert_eq!(fake.called("Target.createTarget").len(), 1);
        // The stream runs again.
        assert_eq!(fake.called("Page.startScreencast").len(), 2);
    }

    #[tokio::test]
    async fn sending_a_tab_somewhere_needs_no_page_but_moves_one_that_runs() {
        let (service, fake, _) = service(LONG);
        service.open("kazomi", "browser:1", "3000", None).unwrap();

        service.navigate("browser:1", "4000").await.unwrap();
        assert_eq!(service.tabs_of("kazomi")[0].url, "http://localhost:4000");
        assert!(fake.called("Page.navigate").is_empty());

        let _watch = service.watch("browser:1", PHONE).await.unwrap();
        assert_eq!(
            fake.called("Page.navigate")[0]["url"],
            "http://localhost:4000"
        );
        service.navigate("browser:1", "example.com").await.unwrap();
        assert_eq!(
            fake.called("Page.navigate")[1]["url"],
            "https://example.com"
        );
        assert!(
            service
                .navigate("browser:1", "file:///etc/hosts")
                .await
                .is_err()
        );
    }

    #[tokio::test]
    async fn a_view_of_a_viewports_own_moves_the_tab_but_not_a_page_running() {
        let (service, fake, _) = service(LONG);
        service.open("kazomi", "browser:1", "3000", None).unwrap();
        let _watch = service.watch("browser:1", PHONE).await.unwrap();

        service.report("browser:1", "http://localhost:3000/in", "Inside");

        let tab = &service.tabs_of("kazomi")[0];
        assert_eq!(tab.url, "http://localhost:3000/in");
        assert_eq!(tab.title, "Inside");
        assert_eq!(fake.called("Page.navigate").len(), 1);

        // Only the web.
        service.report("browser:1", "file:///etc/hosts", "No");
        assert_eq!(service.tabs_of("kazomi")[0].title, "Inside");
    }

    #[tokio::test]
    async fn closing_a_tab_closes_its_page_and_the_last_one_the_browser() {
        let (service, fake, _) = service(LONG);
        service.open("kazomi", "browser:1", "3000", None).unwrap();
        let watch = service.watch("browser:1", PHONE).await.unwrap();
        let mut ended = watch.page.ended();

        service.close("browser:1").await;

        assert!(service.tabs_of("kazomi").is_empty());
        assert_eq!(fake.called("Target.closeTarget").len(), 1);
        ended.wait_for(Option::is_some).await.unwrap();
        assert!(service.engine.lock().await.is_none());
    }

    #[tokio::test]
    async fn a_page_that_ended_is_started_again_for_the_next_watcher() {
        let (service, fake, _) = service(LONG);
        service.open("kazomi", "browser:1", "3000", None).unwrap();
        let watch = service.watch("browser:1", PHONE).await.unwrap();

        fake.say("Target.targetCrashed", json!({ "targetId": "T1" }), None);
        let mut ended = watch.page.ended();
        ended.wait_for(Option::is_some).await.unwrap();
        assert_eq!(ended.borrow().as_deref(), Some("The page crashed."));

        let again = service.watch("browser:1", PHONE).await.unwrap();
        assert!(!Arc::ptr_eq(&watch.page, &again.page));
        assert_eq!(fake.called("Target.createTarget").len(), 2);
    }

    #[tokio::test]
    async fn a_dialog_does_not_stop_the_page() {
        let (service, fake, _) = service(LONG);
        service.open("kazomi", "browser:1", "3000", None).unwrap();
        let _watch = service.watch("browser:1", PHONE).await.unwrap();

        fake.say(
            "Page.javascriptDialogOpening",
            json!({ "type": "alert" }),
            Some("S1"),
        );

        let handled = fake.until_called("Page.handleJavaScriptDialog").await;
        assert_eq!(handled[0]["accept"], true);
    }

    #[tokio::test]
    async fn a_new_window_opens_in_the_tab() {
        let (service, fake, _) = service(LONG);
        service.open("kazomi", "browser:1", "3000", None).unwrap();
        let _watch = service.watch("browser:1", PHONE).await.unwrap();

        fake.say(
            "Target.targetCreated",
            json!({ "targetInfo": { "targetId": "T2", "openerId": "T1", "url": "" } }),
            None,
        );
        fake.say(
            "Target.targetInfoChanged",
            json!({ "targetInfo": { "targetId": "T2", "url": "https://docs.test/" } }),
            None,
        );

        let closed = fake.until_called("Target.closeTarget").await;
        assert_eq!(closed[0]["targetId"], "T2");
        let went = fake.called("Page.navigate");
        assert_eq!(went.last().unwrap()["url"], "https://docs.test/");
    }

    #[tokio::test]
    async fn turning_it_off_stops_what_runs_and_tells_everyone() {
        let (service, fake, _) = service(LONG);
        let mut told = service.subscribe_settings();
        service.open("kazomi", "browser:1", "3000", None).unwrap();
        let _watch = service.watch("browser:1", PHONE).await.unwrap();

        service.settings_changed().await;

        assert_eq!(fake.called("Target.closeTarget").len(), 1);
        assert!(service.engine.lock().await.is_none());
        assert!(told.try_recv().is_ok());
    }

    #[tokio::test]
    async fn a_tab_closing_does_not_stop_the_browser_under_one_opening() {
        let (service, fake, _) = service(LONG);
        service.open("kazomi", "browser:1", "3000", None).unwrap();
        service.open("kazomi", "browser:2", "4000", None).unwrap();

        // Someone is on their way to the second tab's page: it has no page yet.
        let live = service.live("browser:2").unwrap();
        live.viewers.fetch_add(1, Ordering::SeqCst);
        let _first = service.watch("browser:1", PHONE).await.unwrap();

        service.close("browser:1").await;
        assert!(service.engine.lock().await.is_some());

        // Nobody on the way, and no page: it goes.
        live.viewers.fetch_sub(1, Ordering::SeqCst);
        service.close("browser:2").await;
        assert!(service.engine.lock().await.is_none());
        assert_eq!(fake.launches.load(Ordering::SeqCst), 1);
    }

    #[tokio::test]
    async fn a_workspace_takes_its_tabs_with_it() {
        let (service, _, _) = service(LONG);
        service.open("kazomi", "browser:1", "3000", None).unwrap();
        service.open("other", "browser:2", "4000", None).unwrap();

        service.rename_workspace("other", "renamed");
        assert_eq!(service.tabs_of("renamed").len(), 1);

        service.remove_workspace("kazomi").await;
        assert!(service.tabs_of("kazomi").is_empty());
        assert_eq!(service.tabs_of("renamed").len(), 1);
    }
}
