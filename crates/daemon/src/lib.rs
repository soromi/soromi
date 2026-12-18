//! The Soromi daemon: owns PTYs and workspaces, speaks the protocol over a local socket.
//!
//! Ported from the Node/TS daemon (Decision #6). This module tree mirrors the TS domain
//! layout so the two can be diffed during the migration.

pub mod accounts;
pub mod browser;
pub mod cli;
pub mod config;
pub mod files;
pub mod home;
pub mod hooks;
pub mod instance;
pub mod integrations;
pub mod keep_awake;
pub mod models;
pub mod notifications;
pub mod pairing;
pub mod power;
pub mod providers;
pub mod sessions;
pub mod skills;
pub mod sound;
pub mod status;
pub mod system;
pub mod transcript;
pub mod transport;
pub mod updates;
pub mod workspaces;
