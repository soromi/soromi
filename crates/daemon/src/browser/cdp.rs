//! Talking to the browser over its DevTools protocol: JSON messages with a NUL after each, over the
//! pipe it was started with (see `engine`). A call is answered by its `id`; everything else is an
//! event, handed to whoever follows that session (a page), or to the browser's own followers.

use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde_json::{Value, json};
use tokio::io::{AsyncBufReadExt, AsyncRead, AsyncWrite, AsyncWriteExt, BufReader};
use tokio::sync::{broadcast, mpsc, oneshot, watch};

/// How long the browser has to answer a call. A page that is loading still answers.
const CALL_LIMIT: Duration = Duration::from_secs(20);

/// Something the browser said by itself.
#[derive(Debug, Clone)]
pub struct Event {
    pub method: String,
    pub params: Value,
}

type Pending = Arc<Mutex<HashMap<u64, oneshot::Sender<Result<Value, String>>>>>;
type Sessions = Arc<Mutex<HashMap<String, mpsc::UnboundedSender<Event>>>>;

/// A connection to the browser. Ends when the pipe does (`closed`).
pub struct Cdp {
    writes: mpsc::UnboundedSender<Vec<u8>>,
    pending: Pending,
    sessions: Sessions,
    browser_events: broadcast::Sender<Event>,
    closed: watch::Receiver<bool>,
    next: AtomicU64,
}

impl Cdp {
    /// Speaks the protocol over a pipe's two ends, with tasks that end with it.
    pub fn over<R, W>(reader: R, mut writer: W) -> Arc<Self>
    where
        R: AsyncRead + Unpin + Send + 'static,
        W: AsyncWrite + Unpin + Send + 'static,
    {
        let (writes, mut queued) = mpsc::unbounded_channel::<Vec<u8>>();
        tokio::spawn(async move {
            while let Some(message) = queued.recv().await {
                if writer.write_all(&message).await.is_err() || writer.flush().await.is_err() {
                    break;
                }
            }
        });

        let pending: Pending = Arc::default();
        let sessions: Sessions = Arc::default();
        let browser_events = broadcast::channel(256).0;
        let (closed_tx, closed) = watch::channel(false);

        let reading = (pending.clone(), sessions.clone(), browser_events.clone());
        tokio::spawn(async move {
            let (pending, sessions, browser_events) = reading;
            let mut reader = BufReader::new(reader);
            let mut message = Vec::new();
            loop {
                message.clear();
                match reader.read_until(0, &mut message).await {
                    Ok(0) | Err(_) => break,
                    Ok(_) => {}
                }
                if message.last() == Some(&0) {
                    message.pop();
                }
                if let Ok(value) = serde_json::from_slice::<Value>(&message) {
                    route(value, &pending, &sessions, &browser_events);
                }
            }
            // Nothing more will be answered.
            pending.lock().unwrap().clear();
            sessions.lock().unwrap().clear();
            let _ = closed_tx.send(true);
        });

        Arc::new(Self {
            writes,
            pending,
            sessions,
            browser_events,
            closed,
            next: AtomicU64::new(1),
        })
    }

    /// Calls a method of the browser (`session` `None`) or of a page, and waits for its answer.
    pub async fn call(
        &self,
        session: Option<&str>,
        method: &str,
        params: Value,
    ) -> Result<Value, String> {
        let id = self.next.fetch_add(1, Ordering::Relaxed);
        let (answer, answered) = oneshot::channel();
        self.pending.lock().unwrap().insert(id, answer);

        let mut message = json!({ "id": id, "method": method, "params": params });
        if let Some(session) = session {
            message["sessionId"] = json!(session);
        }
        let mut bytes = serde_json::to_vec(&message).map_err(|error| error.to_string())?;
        bytes.push(0);
        if self.writes.send(bytes).is_err() {
            self.pending.lock().unwrap().remove(&id);
            return Err("The browser has closed.".to_string());
        }

        match tokio::time::timeout(CALL_LIMIT, answered).await {
            Ok(Ok(result)) => result,
            Ok(Err(_)) => Err("The browser has closed.".to_string()),
            Err(_) => {
                self.pending.lock().unwrap().remove(&id);
                Err(format!("The browser did not answer {method}."))
            }
        }
    }

    /// Follows a page's events, from now until its session is forgotten.
    pub fn follow(&self, session: &str) -> mpsc::UnboundedReceiver<Event> {
        let (tx, rx) = mpsc::unbounded_channel();
        self.sessions
            .lock()
            .unwrap()
            .insert(session.to_string(), tx);
        rx
    }

    pub fn forget(&self, session: &str) {
        self.sessions.lock().unwrap().remove(session);
    }

    /// Follows the browser's own events (targets coming, changing and going).
    pub fn browser_events(&self) -> broadcast::Receiver<Event> {
        self.browser_events.subscribe()
    }

    /// Turns true when the pipe has ended: the browser is gone.
    pub fn closed(&self) -> watch::Receiver<bool> {
        self.closed.clone()
    }
}

/// Hands one message to whoever waits for it.
fn route(
    value: Value,
    pending: &Pending,
    sessions: &Sessions,
    browser_events: &broadcast::Sender<Event>,
) {
    if let Some(id) = value.get("id").and_then(Value::as_u64) {
        let Some(answer) = pending.lock().unwrap().remove(&id) else {
            return;
        };
        let result = match value.get("error") {
            Some(error) => Err(error
                .get("message")
                .and_then(Value::as_str)
                .unwrap_or("The browser refused.")
                .to_string()),
            None => Ok(value.get("result").cloned().unwrap_or(Value::Null)),
        };
        let _ = answer.send(result);
        return;
    }
    let Some(method) = value.get("method").and_then(Value::as_str) else {
        return;
    };
    let event = Event {
        method: method.to_string(),
        params: value.get("params").cloned().unwrap_or(Value::Null),
    };
    match value.get("sessionId").and_then(Value::as_str) {
        Some(session) => {
            if let Some(follower) = sessions.lock().unwrap().get(session) {
                let _ = follower.send(event);
            }
        }
        None => {
            let _ = browser_events.send(event);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A connection and the far end of its pipe, as the browser has it.
    fn connected() -> (Arc<Cdp>, tokio::io::DuplexStream) {
        let (near, far) = tokio::io::duplex(1 << 16);
        let (reader, writer) = tokio::io::split(near);
        (Cdp::over(reader, writer), far)
    }

    async fn next_message(far: &mut BufReader<tokio::io::DuplexStream>) -> Value {
        let mut bytes = Vec::new();
        far.read_until(0, &mut bytes).await.unwrap();
        bytes.pop();
        serde_json::from_slice(&bytes).unwrap()
    }

    #[tokio::test]
    async fn a_call_is_answered_by_its_id() {
        let (cdp, far) = connected();
        let mut far = BufReader::new(far);

        let call = tokio::spawn({
            let cdp = cdp.clone();
            async move {
                cdp.call(
                    Some("s1"),
                    "Page.navigate",
                    json!({ "url": "http://a.test" }),
                )
                .await
            }
        });
        let sent = next_message(&mut far).await;
        assert_eq!(sent["method"], "Page.navigate");
        assert_eq!(sent["sessionId"], "s1");
        assert_eq!(sent["params"]["url"], "http://a.test");

        let answer = format!(
            "{}\0",
            json!({ "id": sent["id"], "result": { "frameId": "f" } })
        );
        far.get_mut().write_all(answer.as_bytes()).await.unwrap();
        assert_eq!(call.await.unwrap().unwrap()["frameId"], "f");
    }

    #[tokio::test]
    async fn a_refusal_says_why() {
        let (cdp, far) = connected();
        let mut far = BufReader::new(far);

        let call = tokio::spawn({
            let cdp = cdp.clone();
            async move { cdp.call(None, "Nope.nope", json!({})).await }
        });
        let sent = next_message(&mut far).await;
        let answer = format!(
            "{}\0",
            json!({ "id": sent["id"], "error": { "code": -32601, "message": "not found" } })
        );
        far.get_mut().write_all(answer.as_bytes()).await.unwrap();
        assert_eq!(call.await.unwrap().unwrap_err(), "not found");
    }

    #[tokio::test]
    async fn events_go_to_who_follows_them() {
        let (cdp, mut far) = connected();
        let mut page = cdp.follow("s1");
        let mut browser = cdp.browser_events();

        let frames = format!(
            "{}\0{}\0",
            json!({ "method": "Page.loadEventFired", "params": {}, "sessionId": "s1" }),
            json!({ "method": "Target.targetDestroyed", "params": { "targetId": "t" } }),
        );
        far.write_all(frames.as_bytes()).await.unwrap();

        assert_eq!(page.recv().await.unwrap().method, "Page.loadEventFired");
        assert_eq!(
            browser.recv().await.unwrap().method,
            "Target.targetDestroyed"
        );
    }

    #[tokio::test]
    async fn a_closed_pipe_ends_the_calls_waiting() {
        let (cdp, far) = connected();
        let mut closed = cdp.closed();
        let call = tokio::spawn({
            let cdp = cdp.clone();
            async move { cdp.call(None, "Browser.getVersion", json!({})).await }
        });
        tokio::task::yield_now().await;
        drop(far);

        assert!(call.await.unwrap().is_err());
        closed.wait_for(|closed| *closed).await.unwrap();
    }
}
