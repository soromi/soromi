//! The Browser tab against a real browser: a page served from this test, started, streamed, and
//! clicked, typed into and scrolled the way a phone does it. It needs a Chromium-based browser, so
//! it only runs when asked: `cargo test -p soromi-daemon --test browser_chrome -- --ignored`.

use std::sync::Arc;
use std::time::Duration;

use soromi_daemon::browser::discover;
use soromi_daemon::browser::engine::Engine;
use soromi_daemon::browser::page::{Page, PageState, Viewport};
use soromi_protocol::{BrowserAction, BrowserInput};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

const HOME: &str = r#"<!doctype html><html><head><title>Start</title></head>
<body style="margin:0;height:4000px;background:#2a6">
<button id="click" style="position:absolute;left:0;top:0;width:200px;height:100px"
  onclick="document.title='Clicked'">click</button>
<input id="box" style="position:absolute;left:0;top:120px;width:200px;height:40px"
  oninput="document.title='Typed '+this.value"
  onkeydown="if(event.key==='Enter')document.title='Entered '+this.value">
<a href="/two" style="position:absolute;left:0;top:180px;width:200px;height:40px;display:block">two</a>
<a href="/three" target="_blank" style="position:absolute;left:0;top:240px;width:200px;height:40px;display:block">three</a>
<button id="dialog" style="position:absolute;left:0;top:300px;width:200px;height:40px"
  onclick="alert('hello');document.title='After dialog'">dialog</button>
<script>addEventListener('scroll',()=>{document.title='Scrolled'})</script>
</body></html>"#;

/// Serves the pages above until the test ends.
async fn serve() -> u16 {
    let listener = TcpListener::bind(("127.0.0.1", 0)).await.unwrap();
    let port = listener.local_addr().unwrap().port();
    tokio::spawn(async move {
        loop {
            let Ok((mut socket, _)) = listener.accept().await else {
                break;
            };
            tokio::spawn(async move {
                let mut request = [0u8; 2048];
                let read = socket.read(&mut request).await.unwrap_or(0);
                let request = String::from_utf8_lossy(&request[..read]);
                let body = if request.starts_with("GET /two") {
                    "<!doctype html><title>Two</title><body>two</body>".to_string()
                } else if request.starts_with("GET /three") {
                    "<!doctype html><title>Three</title><body>three</body>".to_string()
                } else {
                    HOME.to_string()
                };
                let response = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                    body.len()
                );
                let _ = socket.write_all(response.as_bytes()).await;
            });
        }
    });
    port
}

async fn until(page: &Arc<Page>, what: &str, check: impl Fn(&PageState) -> bool) {
    let mut state = page.state();
    let reached = tokio::time::timeout(Duration::from_secs(15), state.wait_for(|now| check(now)));
    if reached.await.is_err() {
        panic!("never reached {what}: {:?}", page.state().borrow());
    }
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "needs a Chromium-based browser"]
async fn a_real_browser_runs_streams_and_takes_input() {
    let installed = discover::installed();
    let Some(browser) = installed.first() else {
        panic!("no Chromium-based browser here");
    };
    println!("using {} {:?}", browser.name, browser.version);

    let profile = tempfile::tempdir().unwrap();
    let engine = Arc::new(Engine::launch(&browser.path, profile.path()).await.unwrap());
    let port = serve().await;
    let home = format!("http://127.0.0.1:{port}/");
    let viewport = Viewport {
        width: 400,
        height: 700,
        scale: 200,
        mobile: true,
    };

    let page = Page::open(&engine, &home, viewport).await.unwrap();
    // It has its real title, and nothing to go back to.
    page.start_stream().await.unwrap();
    until(&page, "the page's title", |state| {
        state.title == "Start" && !state.can_go_back
    })
    .await;

    // A real picture of it arrives, at the size asked for.
    let mut frames = page.frames();
    tokio::time::timeout(Duration::from_secs(15), frames.wait_for(Option::is_some))
        .await
        .expect("a frame")
        .unwrap();
    let frame = frames.borrow().clone().unwrap();
    use base64::Engine as _;
    let jpeg = base64::engine::general_purpose::STANDARD
        .decode(&frame.data)
        .unwrap();
    assert_eq!(&jpeg[..2], &[0xFF, 0xD8], "a JPEG");
    assert_eq!((frame.width, frame.height), (400, 700));

    // The stream goes on: something on the page changes, and another frame comes.
    frames.mark_unchanged();

    // A tap clicks.
    page.input(&BrowserInput::Tap { x: 100, y: 50 })
        .await
        .unwrap();
    until(&page, "the click", |state| state.title == "Clicked").await;
    tokio::time::timeout(Duration::from_secs(15), frames.changed())
        .await
        .expect("another frame after the page changed")
        .unwrap();

    // Text goes where the focus is, and keys do what they do.
    page.input(&BrowserInput::Tap { x: 100, y: 140 })
        .await
        .unwrap();
    page.input(&BrowserInput::Text {
        text: "héllo".into(),
    })
    .await
    .unwrap();
    until(&page, "the typing", |state| state.title == "Typed héllo").await;
    page.input(&BrowserInput::Key {
        key: "Backspace".into(),
    })
    .await
    .unwrap();
    until(&page, "the backspace", |state| state.title == "Typed héll").await;
    page.input(&BrowserInput::Key {
        key: "Enter".into(),
    })
    .await
    .unwrap();
    until(&page, "the enter", |state| state.title == "Entered héll").await;

    // A dialog would stop the page: it is answered for it.
    page.input(&BrowserInput::Tap { x: 100, y: 320 })
        .await
        .unwrap();
    until(&page, "past the dialog", |state| {
        state.title == "After dialog"
    })
    .await;

    // It reloads.
    page.go(BrowserAction::Reload).await.unwrap();
    until(&page, "the reload", |state| {
        state.title == "Start" && !state.loading
    })
    .await;

    // A link goes somewhere, and the history follows.
    page.input(&BrowserInput::Tap { x: 100, y: 200 })
        .await
        .unwrap();
    until(&page, "the second page", |state| {
        state.title == "Two" && state.url.ends_with("/two") && state.can_go_back
    })
    .await;
    // And the stream carries on across it.
    let mut after = page.frames();
    after.mark_unchanged();
    page.input(&BrowserInput::Wheel {
        x: 100,
        y: 100,
        dx: 0,
        dy: 10,
    })
    .await
    .unwrap();
    page.go(BrowserAction::Back).await.unwrap();
    tokio::time::timeout(Duration::from_secs(15), after.changed())
        .await
        .expect("a frame after moving to another page")
        .unwrap();
    until(&page, "going back", |state| {
        state.title == "Start" && state.can_go_forward
    })
    .await;
    page.go(BrowserAction::Forward).await.unwrap();
    until(&page, "going forward", |state| state.title == "Two").await;
    page.go(BrowserAction::Back).await.unwrap();
    until(&page, "back at the start", |state| state.title == "Start").await;

    // A link that opens a new window opens here instead.
    page.input(&BrowserInput::Tap { x: 100, y: 260 })
        .await
        .unwrap();
    until(&page, "the new window's page", |state| {
        state.title == "Three" && state.url.ends_with("/three")
    })
    .await;

    // A server nothing answers on is an error page, not a failure of the tab.
    page.navigate("http://127.0.0.1:9/").await.unwrap();
    until(&page, "the address it tried", |state| {
        state.url.contains(":9")
    })
    .await;

    // Another size lays it out again, and the stream follows.
    page.navigate(&home).await.unwrap();
    until(&page, "home again", |state| state.title == "Start").await;
    // A wheel scrolls.
    page.input(&BrowserInput::Wheel {
        x: 100,
        y: 500,
        dx: 0,
        dy: 300,
    })
    .await
    .unwrap();
    until(&page, "the scroll", |state| state.title == "Scrolled").await;
    page.resize(Viewport {
        width: 800,
        ..viewport
    })
    .await
    .unwrap();
    let mut frames = page.frames();
    let resized = tokio::time::timeout(
        Duration::from_secs(15),
        frames.wait_for(|frame| frame.as_ref().is_some_and(|frame| frame.width == 800)),
    )
    .await;
    assert!(resized.is_ok(), "a frame at the new size");

    page.close().await;
    let mut ended = page.ended();
    assert!(ended.wait_for(Option::is_some).await.is_ok());

    // Dropping the engine stops the browser: its pipe ends.
    let mut closed = engine.cdp.closed();
    drop(page);
    drop(engine);
    let stopped =
        tokio::time::timeout(Duration::from_secs(15), closed.wait_for(|closed| *closed)).await;
    assert!(stopped.is_ok(), "the browser stopped");
}
