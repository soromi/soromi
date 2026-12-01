//! The Browser tab: pages opened from a session that run on this computer, in a Chromium-based
//! browser installed on it, so `localhost` and everything else this computer reaches load as they
//! would here, from the desktop and from a paired phone alike. Chromium, because it is the engine
//! that can be driven and watched from outside (its DevTools protocol); Safari and Firefox cannot.
//!
//! Off until it is turned on in the app's settings, which say which browser it would use, or that
//! none is installed.

pub mod address;
pub mod cdp;
pub mod discover;
pub mod engine;
pub mod page;
pub mod ports;
pub mod service;
#[cfg(test)]
pub(crate) mod test_support;
pub mod viewer;

use soromi_protocol::{BrowserInstall, BrowserStatus};

/// What the settings say of the Browser tab now: whether it is on, the Chromium-based browsers on
/// this computer (looked for again on every call: one may have been installed since), and the one
/// it uses: the chosen one while it is still there, else the first found.
pub fn status() -> BrowserStatus {
    let installed: Vec<BrowserInstall> = discover::installed();
    let chosen = crate::config::browser_path();
    let path = installed
        .iter()
        .find(|browser| Some(&browser.path) == chosen.as_ref())
        .or_else(|| installed.first())
        .map(|browser| browser.path.clone());
    BrowserStatus {
        // Nothing to run it with: it cannot be on, whatever was set.
        enabled: crate::config::browser_enabled() && path.is_some(),
        installed,
        path,
    }
}
