//! One page running in the browser: where it is, a stream of what it shows, and what is done to it.
//! The stream is the browser's own screencast, one JPEG at a time, each sent only once the last is
//! acknowledged; whoever watches takes the newest, so a slow viewer gets fewer frames, not older.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde_json::{Value, json};
use soromi_protocol::{BrowserAction, BrowserInput, PointerAction};
use tokio::sync::{mpsc, watch};
use tokio::task::AbortHandle;

use super::cdp::{Cdp, Event};
use super::engine::Engine;

/// How often a page may show a new frame: faster costs the computer and the link more than a
/// picture of a page gains from it.
const FRAME_EVERY: Duration = Duration::from_millis(100);
/// The picture's quality: pages are mostly text and flat color, which this keeps legible and small.
const FRAME_QUALITY: u32 = 60;
/// The widest picture sent, in screen pixels, however large the screen.
const FRAME_WIDEST: u32 = 1600;
/// What the browser answers for a page in the middle of moving to another address.
const BETWEEN_PAGES: &str = "Not attached to an active page";
/// How long that is waited out: longer than any move takes to commit.
const BETWEEN_PAGES_WAIT: Duration = Duration::from_millis(100);
const BETWEEN_PAGES_TRIES: u32 = 50;
/// How often a watched page's title is looked at: the browser does not say when it changes, and
/// apps change it as they go.
const TITLE_CHECK: Duration = Duration::from_secs(1);

/// The size a page lays itself out for.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Viewport {
    pub width: u32,
    pub height: u32,
    /// The screen's pixels per page pixel, in hundredths.
    pub scale: u32,
    pub mobile: bool,
}

/// A picture of the page.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PageFrame {
    /// A base64 JPEG, as the browser gives it.
    pub data: String,
    pub width: u32,
    pub height: u32,
}

/// Where the page is.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct PageState {
    pub url: String,
    pub title: String,
    pub loading: bool,
    pub can_go_back: bool,
    pub can_go_forward: bool,
}

/// One page, closed when dropped.
pub struct Page {
    /// The browser it runs in, kept running for as long as this page is.
    _engine: Arc<Engine>,
    cdp: Arc<Cdp>,
    target: String,
    session: String,
    viewport: Mutex<Viewport>,
    casting: AtomicBool,
    frames: watch::Sender<Option<Arc<PageFrame>>>,
    state: watch::Sender<PageState>,
    /// Set when the page is no more: why.
    ended: watch::Sender<Option<String>>,
    tasks: Mutex<Vec<AbortHandle>>,
}

impl Page {
    /// Opens a page at `url`, laid out for `viewport`.
    pub async fn open(
        engine: &Arc<Engine>,
        url: &str,
        viewport: Viewport,
    ) -> Result<Arc<Self>, String> {
        let cdp = engine.cdp.clone();
        let created = cdp
            .call(None, "Target.createTarget", json!({ "url": "about:blank" }))
            .await?;
        let target = text(&created, "targetId").ok_or("The browser opened no page.")?;
        let attached = cdp
            .call(
                None,
                "Target.attachToTarget",
                json!({ "targetId": target, "flatten": true }),
            )
            .await?;
        let session = text(&attached, "sessionId").ok_or("The browser gave no session.")?;

        let events = cdp.follow(&session);
        let page = Arc::new(Self {
            _engine: engine.clone(),
            cdp: cdp.clone(),
            target: target.clone(),
            session: session.clone(),
            viewport: Mutex::new(viewport),
            casting: AtomicBool::new(false),
            frames: watch::channel(None).0,
            state: watch::channel(PageState {
                url: url.to_string(),
                ..PageState::default()
            })
            .0,
            ended: watch::channel(None).0,
            tasks: Mutex::new(Vec::new()),
        });

        page.call("Page.enable", json!({})).await?;
        page.apply_viewport(viewport).await?;
        if let Some(agent) = &engine.user_agent {
            page.call(
                "Emulation.setUserAgentOverride",
                json!({ "userAgent": agent }),
            )
            .await?;
        }
        let tree = page.call("Page.getFrameTree", json!({})).await?;
        let main_frame = tree
            .pointer("/frameTree/frame/id")
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_string();

        page.spawn_followers(events, main_frame);
        page.navigate(url).await?;
        Ok(page)
    }

    /// Calls a method of this page. While it moves to another address the browser briefly has no
    /// page to answer for, and says so: that passes by itself, so it is waited out.
    async fn call(&self, method: &str, params: Value) -> Result<Value, String> {
        let mut tries = 0;
        loop {
            let answer = self
                .cdp
                .call(Some(&self.session), method, params.clone())
                .await;
            match answer {
                Err(error) if error.contains(BETWEEN_PAGES) && tries < BETWEEN_PAGES_TRIES => {
                    tries += 1;
                    tokio::time::sleep(BETWEEN_PAGES_WAIT).await;
                }
                answer => return answer,
            }
        }
    }

    /// Follows the page's events and the browser's news of it, until the page is dropped.
    fn spawn_followers(
        self: &Arc<Self>,
        mut events: mpsc::UnboundedReceiver<Event>,
        main_frame: String,
    ) {
        let weak = Arc::downgrade(self);
        let page_events = tokio::spawn({
            let weak = weak.clone();
            async move {
                while let Some(event) = events.recv().await {
                    let Some(page) = weak.upgrade() else { break };
                    page.on_page_event(&event, &main_frame).await;
                }
            }
        });

        let mut browser_events = self.cdp.browser_events();
        let mut closed = self.cdp.closed();
        let browser = tokio::spawn(async move {
            // New windows this page opened, which are shown in its place.
            let mut popups: Vec<String> = Vec::new();
            loop {
                tokio::select! {
                    event = browser_events.recv() => {
                        let event = match event {
                            Ok(event) => event,
                            Err(tokio::sync::broadcast::error::RecvError::Lagged(_)) => continue,
                            Err(tokio::sync::broadcast::error::RecvError::Closed) => break,
                        };
                        let Some(page) = weak.upgrade() else { break };
                        page.on_browser_event(&event, &mut popups).await;
                    }
                    // Its answer borrows from the channel, and has to go before this task can move on.
                    _ = async { let _ = closed.wait_for(|closed| *closed).await; } => {
                        if let Some(page) = weak.upgrade() {
                            page.end("The browser has closed.");
                        }
                        break;
                    }
                }
            }
        });
        let weak = Arc::downgrade(self);
        let titles = tokio::spawn(async move {
            let mut check = tokio::time::interval(TITLE_CHECK);
            loop {
                check.tick().await;
                let Some(page) = weak.upgrade() else { break };
                if page.casting.load(Ordering::Relaxed) {
                    page.refresh_history().await;
                }
            }
        });
        self.tasks.lock().unwrap().extend([
            page_events.abort_handle(),
            browser.abort_handle(),
            titles.abort_handle(),
        ]);
    }

    async fn on_page_event(&self, event: &Event, main_frame: &str) {
        match event.method.as_str() {
            "Page.screencastFrame" => self.on_frame(&event.params).await,
            "Page.frameNavigated" => {
                let frame = event.params.get("frame");
                let top = frame.is_some_and(|frame| frame.get("parentId").is_none());
                if let (true, Some(url)) = (
                    top,
                    frame
                        .and_then(|frame| frame.get("url"))
                        .and_then(Value::as_str),
                ) {
                    self.state.send_modify(|state| state.url = url.to_string());
                    self.refresh_history().await;
                }
            }
            // A page that changes its address without loading: most apps' own routing.
            "Page.navigatedWithinDocument" => {
                if let Some(url) = event.params.get("url").and_then(Value::as_str) {
                    self.state.send_modify(|state| state.url = url.to_string());
                    self.refresh_history().await;
                }
            }
            "Page.frameStartedLoading" | "Page.frameStoppedLoading" => {
                if event.params.get("frameId").and_then(Value::as_str) == Some(main_frame) {
                    let loading = event.method == "Page.frameStartedLoading";
                    self.state.send_if_modified(|state| {
                        let changed = state.loading != loading;
                        state.loading = loading;
                        changed
                    });
                    self.refresh_history().await;
                }
            }
            "Page.loadEventFired" => self.refresh_history().await,
            // A dialog stops the page until it is answered, and nobody can see one in a picture.
            "Page.javascriptDialogOpening" => {
                let _ = self
                    .call("Page.handleJavaScriptDialog", json!({ "accept": true }))
                    .await;
            }
            _ => {}
        }
    }

    async fn on_browser_event(&self, event: &Event, popups: &mut Vec<String>) {
        let info = event.params.get("targetInfo");
        let id = info
            .and_then(|info| info.get("targetId"))
            .or_else(|| event.params.get("targetId"))
            .and_then(Value::as_str)
            .unwrap_or_default();
        match event.method.as_str() {
            "Target.targetCreated" => {
                let opener = info
                    .and_then(|info| info.get("openerId"))
                    .and_then(Value::as_str);
                if opener == Some(self.target.as_str()) {
                    popups.push(id.to_string());
                    self.follow_popup(info, popups).await;
                }
            }
            "Target.targetInfoChanged" if popups.iter().any(|popup| popup == id) => {
                self.follow_popup(info, popups).await;
            }
            "Target.targetDestroyed" if id == self.target => self.end("The page was closed."),
            "Target.targetCrashed" if id == self.target => self.end("The page crashed."),
            _ => {}
        }
    }

    /// A new window has nowhere to show but here: a link opened in one replaces this page, once it
    /// has an address to go to, and the window closes.
    async fn follow_popup(&self, info: Option<&Value>, popups: &mut Vec<String>) {
        let Some(info) = info else { return };
        let (Some(id), Some(url)) = (text(info, "targetId"), text(info, "url")) else {
            return;
        };
        if !url.starts_with("http") {
            return;
        }
        popups.retain(|popup| *popup != id);
        let _ = self.navigate(&url).await;
        let _ = self
            .cdp
            .call(None, "Target.closeTarget", json!({ "targetId": id }))
            .await;
    }

    async fn on_frame(&self, params: &Value) {
        let Some(data) = text(params, "data") else {
            return;
        };
        let size = |key: &str| {
            params
                .pointer(&format!("/metadata/{key}"))
                .and_then(Value::as_f64)
                .map_or(0, |value| value.round() as u32)
        };
        let frame = PageFrame {
            data,
            width: size("deviceWidth"),
            height: size("deviceHeight"),
        };
        self.frames.send_replace(Some(Arc::new(frame)));

        // The browser sends the next once this is acknowledged, which paces it.
        let session = params.get("sessionId").and_then(Value::as_u64).unwrap_or(0);
        tokio::time::sleep(FRAME_EVERY).await;
        let _ = self
            .call("Page.screencastFrameAck", json!({ "sessionId": session }))
            .await;
    }

    async fn refresh_history(&self) {
        let Ok(history) = self.call("Page.getNavigationHistory", json!({})).await else {
            return;
        };
        let (back, forward) = history_moves(&history);
        let title = history_title(&history);
        self.state.send_if_modified(|state| {
            let changed = state.can_go_back != back
                || state.can_go_forward != forward
                || state.title != title;
            state.can_go_back = back;
            state.can_go_forward = forward;
            state.title = title;
            changed
        });
    }

    fn end(&self, why: &str) {
        self.ended.send_if_modified(|ended| {
            let first = ended.is_none();
            if first {
                *ended = Some(why.to_string());
            }
            first
        });
    }

    /// Goes to an address, already completed.
    pub async fn navigate(&self, url: &str) -> Result<(), String> {
        self.call("Page.navigate", json!({ "url": url })).await?;
        // A server that does not answer gets the browser's error page, which says so; the address
        // stays what was asked for, for the box that shows it.
        self.state.send_modify(|state| state.url = url.to_string());
        Ok(())
    }

    pub async fn go(&self, action: BrowserAction) -> Result<(), String> {
        match action {
            BrowserAction::Reload => self.call("Page.reload", json!({})).await.map(|_| ()),
            BrowserAction::Stop => self.call("Page.stopLoading", json!({})).await.map(|_| ()),
            BrowserAction::Back | BrowserAction::Forward => {
                let history = self.call("Page.getNavigationHistory", json!({})).await?;
                let step = if action == BrowserAction::Back { -1 } else { 1 };
                let Some(entry) = history_entry(&history, step) else {
                    return Ok(());
                };
                self.call("Page.navigateToHistoryEntry", json!({ "entryId": entry }))
                    .await
                    .map(|_| ())
            }
        }
    }

    pub async fn input(&self, input: &BrowserInput) -> Result<(), String> {
        for (method, params) in input_calls(input) {
            self.call(method, params).await?;
        }
        Ok(())
    }

    /// Lays the page out for another size. A stream running is restarted for it.
    pub async fn resize(&self, viewport: Viewport) -> Result<(), String> {
        let changed = {
            let mut held = self.viewport.lock().unwrap();
            let changed = *held != viewport;
            *held = viewport;
            changed
        };
        if !changed {
            return Ok(());
        }
        // The browser will not start a stream over one running.
        let streaming = self.casting.load(Ordering::Relaxed);
        self.stop_stream().await;
        self.apply_viewport(viewport).await?;
        if streaming {
            self.start_stream().await?;
        }
        Ok(())
    }

    async fn apply_viewport(&self, viewport: Viewport) -> Result<(), String> {
        self.call(
            "Emulation.setDeviceMetricsOverride",
            json!({
                "width": viewport.width,
                "height": viewport.height,
                "deviceScaleFactor": viewport.scale as f64 / 100.0,
                "mobile": viewport.mobile,
            }),
        )
        .await
        .map(|_| ())
    }

    /// Starts the stream, if it is not running.
    pub async fn start_stream(&self) -> Result<(), String> {
        if self.casting.swap(true, Ordering::Relaxed) {
            return Ok(());
        }
        let viewport = *self.viewport.lock().unwrap();
        let (width, height) = stream_size(viewport);
        self.call(
            "Page.startScreencast",
            json!({
                "format": "jpeg",
                "quality": FRAME_QUALITY,
                "maxWidth": width,
                "maxHeight": height,
                "everyNthFrame": 1,
            }),
        )
        .await
        .map(|_| ())
    }

    pub async fn stop_stream(&self) {
        if self.casting.swap(false, Ordering::Relaxed) {
            let _ = self.call("Page.stopScreencast", json!({})).await;
        }
    }

    pub fn frames(&self) -> watch::Receiver<Option<Arc<PageFrame>>> {
        self.frames.subscribe()
    }

    pub fn state(&self) -> watch::Receiver<PageState> {
        self.state.subscribe()
    }

    /// Why the page is no more, once it is not.
    pub fn ended(&self) -> watch::Receiver<Option<String>> {
        self.ended.subscribe()
    }

    /// Closes the page in the browser.
    pub async fn close(&self) {
        self.end("The page was closed.");
        let _ = self
            .cdp
            .call(
                None,
                "Target.closeTarget",
                json!({ "targetId": self.target }),
            )
            .await;
        self.cdp.forget(&self.session);
    }
}

impl Drop for Page {
    fn drop(&mut self) {
        for task in self.tasks.lock().unwrap().drain(..) {
            task.abort();
        }
    }
}

fn text(value: &Value, key: &str) -> Option<String> {
    value.get(key).and_then(Value::as_str).map(str::to_string)
}

/// The largest picture to ask for at a size: its screen pixels, held to the widest sent.
fn stream_size(viewport: Viewport) -> (u32, u32) {
    let width = viewport.width * viewport.scale / 100;
    let height = viewport.height * viewport.scale / 100;
    if width <= FRAME_WIDEST {
        return (width, height);
    }
    (FRAME_WIDEST, height * FRAME_WIDEST / width)
}

/// Whether a page's history (`Page.getNavigationHistory`) goes back, and forward. A page starts on
/// a blank one before its first address, which is not somewhere to go back to.
fn history_moves(history: &Value) -> (bool, bool) {
    let index = history
        .get("currentIndex")
        .and_then(Value::as_i64)
        .unwrap_or(0);
    let entries = history.get("entries").and_then(Value::as_array);
    let count = entries.map_or(0, |entries| entries.len() as i64);
    let earlier = usize::try_from(index - 1)
        .ok()
        .and_then(|earlier| entries?.get(earlier))
        .and_then(|entry| entry.get("url"))
        .and_then(Value::as_str);
    (
        index > 0 && earlier != Some("about:blank"),
        index + 1 < count,
    )
}

/// The title of the page the history is on: the browser's only word of it.
fn history_title(history: &Value) -> String {
    let index = history
        .get("currentIndex")
        .and_then(Value::as_u64)
        .unwrap_or(0);
    history
        .get("entries")
        .and_then(Value::as_array)
        .and_then(|entries| entries.get(index as usize))
        .and_then(|entry| entry.get("title"))
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_string()
}

/// The history entry `step` from the current one.
fn history_entry(history: &Value, step: i64) -> Option<i64> {
    let index = history.get("currentIndex")?.as_i64()? + step;
    history
        .get("entries")?
        .as_array()?
        .get(usize::try_from(index).ok()?)?
        .get("id")?
        .as_i64()
}

/// The browser's calls for one thing done to the page.
fn input_calls(input: &BrowserInput) -> Vec<(&'static str, Value)> {
    const MOUSE: &str = "Input.dispatchMouseEvent";
    const KEY: &str = "Input.dispatchKeyEvent";
    let mouse = |kind: &str, x: i32, y: i32, buttons: u32| {
        json!({
            "type": kind, "x": x, "y": y,
            "button": if kind == "mouseMoved" && buttons == 0 { "none" } else { "left" },
            "buttons": buttons, "clickCount": 1,
        })
    };
    match input {
        BrowserInput::Tap { x, y } => vec![
            (MOUSE, mouse("mouseMoved", *x, *y, 0)),
            (MOUSE, mouse("mousePressed", *x, *y, 1)),
            (MOUSE, mouse("mouseReleased", *x, *y, 0)),
        ],
        BrowserInput::Pointer { action, x, y } => vec![(
            MOUSE,
            match action {
                PointerAction::Down => mouse("mousePressed", *x, *y, 1),
                PointerAction::Move => mouse("mouseMoved", *x, *y, 1),
                PointerAction::Up => mouse("mouseReleased", *x, *y, 0),
            },
        )],
        BrowserInput::Wheel { x, y, dx, dy } => vec![(
            MOUSE,
            json!({ "type": "mouseWheel", "x": x, "y": y, "deltaX": dx, "deltaY": dy }),
        )],
        BrowserInput::Key { key } => {
            let Some((code, typed)) = key_code(key) else {
                return Vec::new();
            };
            let mut down = json!({
                "type": "rawKeyDown", "key": key, "code": key,
                "windowsVirtualKeyCode": code, "nativeVirtualKeyCode": code,
            });
            let mut calls = Vec::new();
            if let Some(typed) = typed {
                // A key that also types: Chromium wants its text on a `keyDown`.
                down["type"] = json!("keyDown");
                down["text"] = json!(typed);
                down["unmodifiedText"] = json!(typed);
            }
            calls.push((KEY, down));
            calls.push((
                KEY,
                json!({
                    "type": "keyUp", "key": key, "code": key,
                    "windowsVirtualKeyCode": code, "nativeVirtualKeyCode": code,
                }),
            ));
            calls
        }
        BrowserInput::Text { text } => vec![("Input.insertText", json!({ "text": text }))],
    }
}

/// A named key's code, and what it types if anything. One not known does nothing.
fn key_code(key: &str) -> Option<(u32, Option<&'static str>)> {
    Some(match key {
        "Enter" => (13, Some("\r")),
        "Tab" => (9, Some("\t")),
        "Backspace" => (8, None),
        "Delete" => (46, None),
        "Escape" => (27, None),
        "ArrowLeft" => (37, None),
        "ArrowUp" => (38, None),
        "ArrowRight" => (39, None),
        "ArrowDown" => (40, None),
        "Home" => (36, None),
        "End" => (35, None),
        "PageUp" => (33, None),
        "PageDown" => (34, None),
        _ => return None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_picture_is_the_screens_size_held_to_the_widest() {
        let phone = Viewport {
            width: 412,
            height: 800,
            scale: 263,
            mobile: true,
        };
        assert_eq!(stream_size(phone), (1083, 2104));
        let big = Viewport {
            width: 1600,
            height: 1000,
            scale: 200,
            mobile: false,
        };
        assert_eq!(stream_size(big), (1600, 1000));
    }

    #[test]
    fn history_says_where_it_can_go() {
        let history = json!({
            "currentIndex": 1,
            "entries": [{ "id": 10 }, { "id": 11 }, { "id": 12 }],
        });
        assert_eq!(history_moves(&history), (true, true));
        assert_eq!(history_entry(&history, -1), Some(10));
        assert_eq!(history_entry(&history, 1), Some(12));

        let first = json!({ "currentIndex": 0, "entries": [{ "id": 10 }] });
        assert_eq!(history_moves(&first), (false, false));
        assert_eq!(history_entry(&first, -1), None);
        assert_eq!(history_entry(&first, 1), None);

        // The blank page every page starts on is not somewhere to go back to.
        let opened = json!({
            "currentIndex": 1,
            "entries": [
                { "id": 1, "url": "about:blank", "title": "" },
                { "id": 2, "url": "http://a.test/", "title": "A" },
            ],
        });
        assert_eq!(history_moves(&opened), (false, false));
        assert_eq!(history_title(&opened), "A");
    }

    #[test]
    fn a_tap_is_a_whole_click() {
        let calls = input_calls(&BrowserInput::Tap { x: 10, y: 20 });
        let kinds: Vec<_> = calls
            .iter()
            .map(|(_, params)| params["type"].as_str().unwrap())
            .collect();
        assert_eq!(kinds, ["mouseMoved", "mousePressed", "mouseReleased"]);
        assert_eq!(calls[1].1["x"], 10);
        assert_eq!(calls[1].1["button"], "left");
    }

    #[test]
    fn enter_types_and_an_unknown_key_does_nothing() {
        let enter = input_calls(&BrowserInput::Key {
            key: "Enter".into(),
        });
        assert_eq!(enter[0].1["type"], "keyDown");
        assert_eq!(enter[0].1["text"], "\r");
        assert_eq!(enter[1].1["type"], "keyUp");

        let back = input_calls(&BrowserInput::Key {
            key: "Backspace".into(),
        });
        assert_eq!(back[0].1["type"], "rawKeyDown");

        assert!(input_calls(&BrowserInput::Key { key: "F13".into() }).is_empty());
    }

    #[test]
    fn text_is_inserted_whole() {
        let calls = input_calls(&BrowserInput::Text {
            text: "héllo".into(),
        });
        assert_eq!(calls[0].0, "Input.insertText");
        assert_eq!(calls[0].1["text"], "héllo");
    }
}
