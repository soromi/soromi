//! A stand-in browser for tests: answers every call, keeps what it was asked, and says what a test
//! tells it, over the same pipe protocol a real one speaks.

use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde_json::{Value, json};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::sync::broadcast;

use super::cdp::Cdp;
use super::engine::Engine;
use super::service::{Backend, BrowserService};

/// A stand-in browser.
#[derive(Clone)]
pub struct FakeBrowser {
    pub calls: Arc<Mutex<Vec<(String, Value)>>>,
    pub say: broadcast::Sender<Value>,
    pub launches: Arc<AtomicUsize>,
}

impl FakeBrowser {
    pub fn called(&self, method: &str) -> Vec<Value> {
        self.calls
            .lock()
            .unwrap()
            .iter()
            .filter(|(name, _)| name == method)
            .map(|(_, params)| params.clone())
            .collect()
    }

    pub fn say(&self, method: &str, params: Value, session: Option<&str>) {
        let mut message = json!({ "method": method, "params": params });
        if let Some(session) = session {
            message["sessionId"] = json!(session);
        }
        let _ = self.say.send(message);
    }

    pub async fn until_called(&self, method: &str) -> Vec<Value> {
        for _ in 0..200 {
            let calls = self.called(method);
            if !calls.is_empty() {
                return calls;
            }
            tokio::time::sleep(Duration::from_millis(5)).await;
        }
        panic!("{method} was never called");
    }
}

fn answer(method: &str) -> Value {
    match method {
        "Target.createTarget" => json!({ "targetId": "T1" }),
        "Target.attachToTarget" => json!({ "sessionId": "S1" }),
        "Page.getFrameTree" => json!({ "frameTree": { "frame": { "id": "F1" } } }),
        "Page.getNavigationHistory" => {
            json!({
                "currentIndex": 1,
                "entries": [{ "id": 1, "title": "Home" }, { "id": 2, "title": "Log in" }],
            })
        }
        _ => json!({}),
    }
}

/// A service on a stand-in browser, on or off by the flag it returns.
pub fn service(grace: Duration) -> (Arc<BrowserService>, FakeBrowser, Arc<AtomicBool>) {
    let fake = FakeBrowser {
        calls: Arc::default(),
        say: broadcast::channel(64).0,
        launches: Arc::default(),
    };
    let enabled = Arc::new(AtomicBool::new(true));
    let backend = Backend {
        enabled: Box::new({
            let enabled = enabled.clone();
            move || enabled.load(Ordering::SeqCst)
        }),
        launch: Box::new({
            let fake = fake.clone();
            move || {
                let fake = fake.clone();
                Box::pin(async move {
                    fake.launches.fetch_add(1, Ordering::SeqCst);
                    let (near, far) = tokio::io::duplex(1 << 16);
                    let (reader, writer) = tokio::io::split(near);
                    tokio::spawn(run_fake(far, fake));
                    Ok(Engine::over(Cdp::over(reader, writer)))
                })
            }
        }),
        page_grace: grace,
    };
    (BrowserService::with_backend(backend), fake, enabled)
}

async fn run_fake(far: tokio::io::DuplexStream, fake: FakeBrowser) {
    let (reader, mut writer) = tokio::io::split(far);
    let mut reader = BufReader::new(reader);
    let mut heard = fake.say.subscribe();
    loop {
        let mut bytes = Vec::new();
        tokio::select! {
            read = reader.read_until(0, &mut bytes) => {
                if !matches!(read, Ok(n) if n > 0) { break }
                bytes.pop();
                let message: Value = serde_json::from_slice(&bytes).unwrap();
                let method = message["method"].as_str().unwrap().to_string();
                let reply = json!({ "id": message["id"], "result": answer(&method) });
                fake.calls.lock().unwrap().push((method, message["params"].clone()));
                let line = format!("{reply}\0");
                if writer.write_all(line.as_bytes()).await.is_err() { break }
            }
            said = heard.recv() => {
                let Ok(said) = said else { break };
                let line = format!("{said}\0");
                if writer.write_all(line.as_bytes()).await.is_err() { break }
            }
        }
    }
}
