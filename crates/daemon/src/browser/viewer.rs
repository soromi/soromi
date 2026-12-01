//! A viewport's side of the Browser tabs, one per connection: its streams, paced by what it has
//! drawn, and what it does to the pages, in the order it did them.

use std::collections::HashMap;
use std::sync::Arc;
use std::sync::atomic::{AtomicU32, Ordering};
use std::time::Duration;

use soromi_protocol::{BrowserAction, BrowserInput, ServerMessage};
use tokio::sync::{Notify, mpsc, watch};
use tokio::task::JoinHandle;
use tokio::time::Instant;

use super::page::Viewport;
use super::service::BrowserService;
use crate::transport::outbound::Outbound;

/// How many frames may be on their way at once: one drawn while the next crosses the link.
const IN_FLIGHT: u32 = 2;
/// How long a frame may go unacknowledged before it is taken as lost.
const ACK_LIMIT: Duration = Duration::from_secs(3);

/// Something a viewport does to a page, which has to happen in the order it was done.
pub enum Command {
    Navigate(String),
    Go(BrowserAction),
    Input(BrowserInput),
}

struct Stream {
    task: JoinHandle<()>,
    size: watch::Sender<Viewport>,
    acked: Arc<AtomicU32>,
    drawn: Arc<Notify>,
}

/// A connection's Browser tabs. Dropping it stops them all.
pub struct BrowserLink {
    service: Arc<BrowserService>,
    out: Outbound,
    streams: HashMap<String, Stream>,
    commands: mpsc::UnboundedSender<(String, Command)>,
    driver: JoinHandle<()>,
}

impl BrowserLink {
    pub fn new(service: Arc<BrowserService>, out: Outbound) -> Self {
        let (commands, mut queued) = mpsc::unbounded_channel::<(String, Command)>();
        let driver = tokio::spawn({
            let service = service.clone();
            let out = out.clone();
            async move {
                while let Some((tab, command)) = queued.recv().await {
                    let done = match &command {
                        Command::Navigate(url) => service.navigate(&tab, url).await,
                        Command::Go(action) => service.go(&tab, *action).await,
                        Command::Input(input) => service.input(&tab, input).await,
                    };
                    if let Err(message) = done {
                        let _ = out.send(ServerMessage::BrowserFailed { tab, message });
                    }
                }
            }
        });
        Self {
            service,
            out,
            streams: HashMap::new(),
            commands,
            driver,
        }
    }

    /// Does something to a tab's page, after whatever was asked before it.
    pub fn command(&self, tab: String, command: Command) {
        let _ = self.commands.send((tab, command));
    }

    /// Starts watching a tab, or changes the size of the watch already running.
    pub fn watch(&mut self, tab: String, viewport: Viewport) {
        if let Some(stream) = self.streams.get(&tab)
            && !stream.task.is_finished()
        {
            stream.size.send_replace(viewport);
            return;
        }
        let (size, sizes) = watch::channel(viewport);
        let acked = Arc::new(AtomicU32::new(0));
        let drawn = Arc::new(Notify::new());
        let task = tokio::spawn(run_stream(
            self.service.clone(),
            tab.clone(),
            sizes,
            acked.clone(),
            drawn.clone(),
            self.out.clone(),
        ));
        if let Some(old) = self.streams.insert(
            tab,
            Stream {
                task,
                size,
                acked,
                drawn,
            },
        ) {
            old.task.abort();
        }
    }

    pub fn unwatch(&mut self, tab: &str) {
        if let Some(stream) = self.streams.remove(tab) {
            stream.task.abort();
        }
    }

    /// A frame was drawn: the next can go.
    pub fn frame_drawn(&self, tab: &str, seq: u32) {
        if let Some(stream) = self.streams.get(tab) {
            stream.acked.fetch_max(seq, Ordering::SeqCst);
            stream.drawn.notify_one();
        }
    }
}

impl Drop for BrowserLink {
    fn drop(&mut self) {
        self.driver.abort();
        for stream in self.streams.values() {
            stream.task.abort();
        }
    }
}

/// Follows one tab for one viewport until it is stopped, or the page ends.
async fn run_stream(
    service: Arc<BrowserService>,
    tab: String,
    mut sizes: watch::Receiver<Viewport>,
    acked: Arc<AtomicU32>,
    drawn: Arc<Notify>,
    out: Outbound,
) {
    let viewport = *sizes.borrow_and_update();
    let watch = match service.watch(&tab, viewport).await {
        Ok(watch) => watch,
        Err(message) => {
            let _ = out.send(ServerMessage::BrowserFailed { tab, message });
            return;
        }
    };
    let page = watch.page.clone();
    let mut frames = page.frames();
    let mut state = page.state();
    let mut ended = page.ended();
    // A page returned to has a frame already, and may show nothing new for a while.
    frames.mark_changed();
    state.mark_changed();

    let mut sent: u32 = 0;
    let mut waiting = false;
    let mut last_sent = Instant::now();
    loop {
        tokio::select! {
            changed = frames.changed() => {
                if changed.is_err() { break }
                waiting = frames.borrow().is_some();
            }
            changed = state.changed() => {
                if changed.is_err() { break }
                let now = state.borrow_and_update().clone();
                let message = ServerMessage::BrowserState {
                    tab: tab.clone(),
                    url: now.url,
                    title: now.title,
                    loading: now.loading,
                    can_go_back: now.can_go_back,
                    can_go_forward: now.can_go_forward,
                };
                if out.stream_message(message).await.is_err() { break }
            }
            changed = ended.changed() => {
                if changed.is_err() { break }
                let why = ended.borrow_and_update().clone();
                if let Some(message) = why {
                    let _ = out.send(ServerMessage::BrowserFailed { tab: tab.clone(), message });
                    break;
                }
            }
            changed = sizes.changed() => {
                if changed.is_err() { break }
                let viewport = *sizes.borrow_and_update();
                if let Err(message) = page.resize(viewport).await {
                    let _ = out.send(ServerMessage::BrowserFailed { tab: tab.clone(), message });
                }
            }
            _ = drawn.notified() => {}
            // Something was lost on the way: go on rather than stop for good.
            _ = tokio::time::sleep_until(last_sent + ACK_LIMIT), if waiting && sent > acked.load(Ordering::SeqCst) => {
                acked.store(sent, Ordering::SeqCst);
            }
        }

        if waiting && sent.wrapping_sub(acked.load(Ordering::SeqCst)) < IN_FLIGHT {
            let frame = frames.borrow_and_update().clone();
            waiting = false;
            if let Some(frame) = frame {
                sent += 1;
                last_sent = Instant::now();
                let message = ServerMessage::BrowserFrame {
                    tab: tab.clone(),
                    seq: sent,
                    data: frame.data.clone(),
                    width: frame.width,
                    height: frame.height,
                };
                if out.stream_message(message).await.is_err() {
                    break;
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::super::test_support::service;
    use super::*;
    use crate::transport::outbound::Frame;
    use serde_json::json;
    use soromi_protocol::ServerMessage;
    use tokio::sync::mpsc::Receiver;

    const PHONE: Viewport = Viewport {
        width: 400,
        height: 800,
        scale: 200,
        mobile: true,
    };

    /// The next message on the connection, up to a time limit; `None` if nothing comes.
    async fn next_message(rx: &mut Receiver<Frame>, ms: u64) -> Option<ServerMessage> {
        match tokio::time::timeout(Duration::from_millis(ms), rx.recv()).await {
            Ok(Some(Frame::Message(message))) => Some(message),
            _ => None,
        }
    }

    /// The next frame's sequence and data, past anything else said.
    async fn next_frame(rx: &mut Receiver<Frame>, ms: u64) -> Option<(u32, String)> {
        loop {
            match next_message(rx, ms).await? {
                ServerMessage::BrowserFrame { seq, data, .. } => return Some((seq, data)),
                _ => continue,
            }
        }
    }

    fn frame_event(data: &str, session: u64) -> serde_json::Value {
        json!({
            "data": data, "sessionId": session,
            "metadata": { "deviceWidth": 400.0, "deviceHeight": 800.0 },
        })
    }

    #[tokio::test]
    async fn a_slow_viewer_gets_the_newest_frame_not_every_frame() {
        let (service, fake, _) = service(Duration::from_secs(600));
        service.open("kazomi", "browser:1", "3000", None).unwrap();
        let (out, mut rx, _) = Outbound::channel();
        let mut link = BrowserLink::new(service, out);

        link.watch("browser:1".into(), PHONE);
        fake.until_called("Page.startScreencast").await;

        // Two may be on their way before any is drawn.
        fake.say("Page.screencastFrame", frame_event("one", 1), Some("S1"));
        let (first, data) = next_frame(&mut rx, 2000).await.expect("the first");
        assert_eq!((first, data.as_str()), (1, "one"));
        fake.say("Page.screencastFrame", frame_event("two", 2), Some("S1"));
        let (second, data) = next_frame(&mut rx, 2000).await.expect("the second");
        assert_eq!((second, data.as_str()), (2, "two"));

        // A third waits, and a fourth takes its place while nothing is being drawn.
        fake.say("Page.screencastFrame", frame_event("three", 3), Some("S1"));
        fake.until_called("Page.screencastFrameAck").await;
        tokio::time::sleep(Duration::from_millis(250)).await;
        fake.say("Page.screencastFrame", frame_event("four", 4), Some("S1"));
        assert_eq!(
            next_frame(&mut rx, 400).await,
            None,
            "nothing while two are unanswered"
        );

        // One is drawn: the newest goes, and the one it replaced never does.
        link.frame_drawn("browser:1", second);
        let (third, data) = next_frame(&mut rx, 2000).await.expect("the newest");
        assert_eq!((third, data.as_str()), (3, "four"));
    }

    #[tokio::test]
    async fn a_lost_acknowledgment_does_not_stop_the_stream_for_good() {
        let (service, fake, _) = service(Duration::from_secs(600));
        service.open("kazomi", "browser:1", "3000", None).unwrap();
        let (out, mut rx, _) = Outbound::channel();
        let mut link = BrowserLink::new(service, out);
        link.watch("browser:1".into(), PHONE);
        fake.until_called("Page.startScreencast").await;
        fake.say("Page.screencastFrame", frame_event("one", 1), Some("S1"));
        next_frame(&mut rx, 2000).await.expect("the first");
        fake.say("Page.screencastFrame", frame_event("two", 2), Some("S1"));
        next_frame(&mut rx, 2000).await.expect("the second");
        tokio::time::sleep(Duration::from_millis(250)).await;
        fake.say("Page.screencastFrame", frame_event("three", 3), Some("S1"));

        // Neither is ever answered. Past the limit, it goes on.
        let (seq, data) = next_frame(&mut rx, ACK_LIMIT.as_millis() as u64 + 2000)
            .await
            .expect("it carries on");
        assert_eq!((seq, data.as_str()), (3, "three"));
    }

    #[tokio::test]
    async fn a_viewer_is_told_where_the_page_is_and_when_it_fails() {
        let (service, fake, enabled) = service(Duration::from_secs(600));
        service.open("kazomi", "browser:1", "3000", None).unwrap();
        let (out, mut rx, _) = Outbound::channel();
        let mut link = BrowserLink::new(service, out);

        link.watch("browser:1".into(), PHONE);
        let said = next_message(&mut rx, 2000).await.expect("where it is");
        assert!(
            matches!(&said, ServerMessage::BrowserState { url, .. } if url == "http://localhost:3000"),
            "{said:?}"
        );

        fake.say("Target.targetCrashed", json!({ "targetId": "T1" }), None);
        loop {
            match next_message(&mut rx, 2000).await.expect("the failure") {
                ServerMessage::BrowserFailed { message, .. } => {
                    assert_eq!(message, "The page crashed.");
                    break;
                }
                _ => continue,
            }
        }

        // Asked again with the feature off, it says so.
        enabled.store(false, std::sync::atomic::Ordering::SeqCst);
        link.watch("browser:1".into(), PHONE);
        loop {
            match next_message(&mut rx, 2000).await.expect("the refusal") {
                ServerMessage::BrowserFailed { message, .. } => {
                    assert!(message.contains("off"), "{message}");
                    break;
                }
                _ => continue,
            }
        }
    }

    #[tokio::test]
    async fn what_is_done_to_a_page_happens_in_order() {
        let (service, fake, _) = service(Duration::from_secs(600));
        service.open("kazomi", "browser:1", "3000", None).unwrap();
        let (out, mut rx, _) = Outbound::channel();
        let mut link = BrowserLink::new(service, out);
        link.watch("browser:1".into(), PHONE);
        fake.until_called("Page.startScreencast").await;

        for dy in [1, 2, 3, 4, 5] {
            link.command(
                "browser:1".into(),
                Command::Input(BrowserInput::Wheel {
                    x: 0,
                    y: 0,
                    dx: 0,
                    dy,
                }),
            );
        }
        link.command(
            "browser:1".into(),
            Command::Navigate("file:///etc/hosts".into()),
        );

        loop {
            match next_message(&mut rx, 2000).await.expect("the refusal") {
                ServerMessage::BrowserFailed { message, .. } => {
                    assert!(message.contains("web addresses"), "{message}");
                    break;
                }
                _ => continue,
            }
        }
        let wheels: Vec<i64> = fake
            .called("Input.dispatchMouseEvent")
            .iter()
            .filter_map(|call| call["deltaY"].as_i64())
            .collect();
        assert_eq!(wheels, [1, 2, 3, 4, 5]);
    }
}
