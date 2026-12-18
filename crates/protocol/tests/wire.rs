//! Pins the JSON wire format against the TypeScript `@soromi/protocol` zod schemas: kebab-case
//! `type` tags, camelCase fields, the `type` rename on directory entries, and omitted optionals.

use std::collections::HashMap;

use serde_json::{Value, json};
use soromi_protocol::{
    AccountProfile, AgentAccount, BrowserAction, BrowserInput, ChatCursor, ChatEvent, ChatFile,
    CheckState, ClientMessage, DeviceRoute, DeviceSummary, DirEntry, EntryKind, HostInfo,
    IncompatibleAction, Integration, IntegrationArgEdit, IntegrationEdit, IntegrationSpec,
    IntegrationStatus, IntegrationTransport, IntegrationValueEdit, KeepAwakeMode, Launcher,
    LocalPort, LoginUsage, MergeState, PastConversation, PermissionMode, PointerAction,
    ProviderConfig, PullRequestSummary, QueuedTurn, RemoteConfig, RemoteDefaults, ReviewDecision,
    SavedModel, ServerMessage, SessionMode, SessionSummary, ShellSummary, ShownValue, SignInStep,
    SlashCommand, Status, SubAgent, WorkspaceSummary,
};

fn assert_client(msg: ClientMessage, expected: Value) {
    assert_eq!(serde_json::to_value(&msg).unwrap(), expected, "serialize");
    assert_eq!(
        serde_json::from_value::<ClientMessage>(expected).unwrap(),
        msg,
        "deserialize"
    );
}

#[test]
fn conversations_are_listed_and_resumed() {
    assert_client(
        ClientMessage::ListConversations {
            workspace: "kazomi".into(),
            query: Some("login".into()),
        },
        json!({ "type": "list-conversations", "workspace": "kazomi", "query": "login" }),
    );
    assert_client(
        ClientMessage::ResumeConversation {
            workspace: "kazomi".into(),
            conversation: "c1".into(),
            agent: "claude".into(),
            account: "personal".into(),
            mode: None,
        },
        json!({
            "type": "resume-conversation",
            "workspace": "kazomi",
            "conversation": "c1",
            "agent": "claude",
            "account": "personal"
        }),
    );
    assert_server(
        ServerMessage::ConversationList {
            workspace: "kazomi".into(),
            query: None,
            conversations: vec![PastConversation {
                id: "c1".into(),
                agent: "claude".into(),
                account: "personal".into(),
                title: "Fix the login bug".into(),
                last_prompt: Some("now add a test".into()),
                updated: 1_700_000_000,
                session: Some("s1".into()),
            }],
        },
        json!({
            "type": "conversation-list",
            "workspace": "kazomi",
            "conversations": [{
                "id": "c1",
                "agent": "claude",
                "account": "personal",
                "title": "Fix the login bug",
                "lastPrompt": "now add a test",
                "updated": 1_700_000_000,
                "session": "s1"
            }]
        }),
    );
}

#[test]
fn a_browser_tab_is_opened_watched_and_driven() {
    assert_client(
        ClientMessage::BrowserOpen {
            workspace: "kazomi".into(),
            tab: "browser:1".into(),
            url: "3000".into(),
        },
        json!({ "type": "browser-open", "workspace": "kazomi", "tab": "browser:1", "url": "3000" }),
    );
    assert_client(
        ClientMessage::BrowserWatch {
            tab: "browser:1".into(),
            width: 412,
            height: 800,
            scale: 263,
            mobile: true,
        },
        json!({
            "type": "browser-watch", "tab": "browser:1",
            "width": 412, "height": 800, "scale": 263, "mobile": true,
        }),
    );
    assert_client(
        ClientMessage::BrowserGo {
            tab: "browser:1".into(),
            action: BrowserAction::Back,
        },
        json!({ "type": "browser-go", "tab": "browser:1", "action": "back" }),
    );
    assert_client(
        ClientMessage::BrowserFrameAck {
            tab: "browser:1".into(),
            seq: 7,
        },
        json!({ "type": "browser-frame-ack", "tab": "browser:1", "seq": 7 }),
    );
    for (input, expected) in [
        (
            BrowserInput::Tap { x: 10, y: 20 },
            json!({ "kind": "tap", "x": 10, "y": 20 }),
        ),
        (
            BrowserInput::Pointer {
                action: PointerAction::Move,
                x: 1,
                y: 2,
            },
            json!({ "kind": "pointer", "action": "move", "x": 1, "y": 2 }),
        ),
        (
            BrowserInput::Wheel {
                x: 1,
                y: 2,
                dx: 0,
                dy: 30,
            },
            json!({ "kind": "wheel", "x": 1, "y": 2, "dx": 0, "dy": 30 }),
        ),
        (
            BrowserInput::Key {
                key: "Enter".into(),
            },
            json!({ "kind": "key", "key": "Enter" }),
        ),
        (
            BrowserInput::Text { text: "hi".into() },
            json!({ "kind": "text", "text": "hi" }),
        ),
    ] {
        assert_client(
            ClientMessage::BrowserInput {
                tab: "browser:1".into(),
                input,
            },
            json!({ "type": "browser-input", "tab": "browser:1", "input": expected }),
        );
    }
    assert_client(
        ClientMessage::BrowserReport {
            tab: "browser:1".into(),
            url: "http://localhost:3000/".into(),
            title: "App".into(),
        },
        json!({
            "type": "browser-report", "tab": "browser:1",
            "url": "http://localhost:3000/", "title": "App",
        }),
    );
    assert_server(
        ServerMessage::BrowserFrame {
            tab: "browser:1".into(),
            seq: 7,
            data: "AAAA".into(),
            width: 412,
            height: 800,
        },
        json!({
            "type": "browser-frame", "tab": "browser:1", "seq": 7,
            "data": "AAAA", "width": 412, "height": 800,
        }),
    );
    assert_server(
        ServerMessage::BrowserState {
            tab: "browser:1".into(),
            url: "http://localhost:3000/".into(),
            title: "App".into(),
            loading: false,
            can_go_back: true,
            can_go_forward: false,
        },
        json!({
            "type": "browser-state", "tab": "browser:1",
            "url": "http://localhost:3000/", "title": "App",
            "loading": false, "canGoBack": true, "canGoForward": false,
        }),
    );
    assert_server(
        ServerMessage::LocalPorts {
            ports: vec![
                LocalPort {
                    port: 5173,
                    process: Some("node".into()),
                },
                LocalPort {
                    port: 8080,
                    process: None,
                },
            ],
        },
        json!({
            "type": "local-ports",
            "ports": [{ "port": 5173, "process": "node" }, { "port": 8080 }],
        }),
    );
}

#[test]
fn a_sign_in_is_started_answered_and_followed() {
    assert_client(
        ClientMessage::StartSignIn {
            provider: "claude".into(),
            config_dir: "~/.soromi/accounts/work/claude".into(),
        },
        json!({
            "type": "start-sign-in",
            "provider": "claude",
            "configDir": "~/.soromi/accounts/work/claude"
        }),
    );
    assert_client(
        ClientMessage::SignInCode {
            provider: "claude".into(),
            config_dir: "~/c".into(),
            code: "abc#def".into(),
        },
        json!({ "type": "sign-in-code", "provider": "claude", "configDir": "~/c", "code": "abc#def" }),
    );
    assert_client(
        ClientMessage::CancelSignIn {
            provider: "codex".into(),
            config_dir: "~/x".into(),
        },
        json!({ "type": "cancel-sign-in", "provider": "codex", "configDir": "~/x" }),
    );
    assert_server(
        ServerMessage::SignIn {
            provider: "codex".into(),
            config_dir: "~/x".into(),
            step: SignInStep::Open {
                url: "https://auth.openai.com/codex/device".into(),
                code: Some("9FWZ-KWIMR".into()),
                paste: false,
                opened: false,
            },
        },
        json!({
            "type": "sign-in",
            "provider": "codex",
            "configDir": "~/x",
            "step": {
                "state": "open",
                "url": "https://auth.openai.com/codex/device",
                "code": "9FWZ-KWIMR",
                "paste": false,
                "opened": false
            }
        }),
    );
    assert_server(
        ServerMessage::SignIn {
            provider: "claude".into(),
            config_dir: "~/c".into(),
            step: SignInStep::Failed {
                message: "Invalid code".into(),
            },
        },
        json!({
            "type": "sign-in",
            "provider": "claude",
            "configDir": "~/c",
            "step": { "state": "failed", "message": "Invalid code" }
        }),
    );
}

#[test]
fn client_chat_queue_and_unqueue() {
    assert_client(
        ClientMessage::ChatQueue {
            session: "s1".into(),
            text: "then run the tests".into(),
            files: Vec::new(),
        },
        json!({ "type": "chat-queue", "session": "s1", "text": "then run the tests", "files": [] }),
    );
    assert_client(
        ClientMessage::ChatUnqueue {
            session: "s1".into(),
            id: "q1".into(),
            send: true,
        },
        json!({ "type": "chat-unqueue", "session": "s1", "id": "q1", "send": true }),
    );
}

fn assert_server(msg: ServerMessage, expected: Value) {
    assert_eq!(serde_json::to_value(&msg).unwrap(), expected, "serialize");
    assert_eq!(
        serde_json::from_value::<ServerMessage>(expected).unwrap(),
        msg,
        "deserialize"
    );
}

#[test]
fn client_attach_and_resize() {
    assert_client(
        ClientMessage::Attach {
            session: "s1".into(),
            chat: None,
        },
        json!({ "type": "attach", "session": "s1" }),
    );
    assert_client(
        ClientMessage::Resize {
            session: "s1".into(),
            cols: 120,
            rows: 40,
        },
        json!({ "type": "resize", "session": "s1", "cols": 120, "rows": 40 }),
    );
}

#[test]
fn client_open_session_omits_absent_account() {
    assert_client(
        ClientMessage::OpenSession {
            workspace: "kazomi".into(),
            agent: "claude".into(),
            account: None,
            mode: None,
        },
        json!({ "type": "open-session", "workspace": "kazomi", "agent": "claude" }),
    );
    assert_client(
        ClientMessage::OpenSession {
            workspace: "kazomi".into(),
            agent: "codex".into(),
            account: Some("work".into()),
            mode: Some(SessionMode::Chat),
        },
        json!({
            "type": "open-session",
            "workspace": "kazomi",
            "agent": "codex",
            "account": "work",
            "mode": "chat"
        }),
    );
}

#[test]
fn client_register_push_carries_a_token_or_takes_it_back() {
    assert_client(
        ClientMessage::RegisterPush {
            token: Some("ExponentPushToken[abc]".into()),
        },
        json!({ "type": "register-push", "token": "ExponentPushToken[abc]" }),
    );
    assert_client(
        ClientMessage::RegisterPush { token: None },
        json!({ "type": "register-push", "token": null }),
    );
    // A client may leave the token out to the same effect.
    assert_eq!(
        serde_json::from_value::<ClientMessage>(json!({ "type": "register-push" })).unwrap(),
        ClientMessage::RegisterPush { token: None },
    );
}

#[test]
fn git_messages_name_the_folder_and_default_to_the_root() {
    assert_client(
        ClientMessage::GitStatus {
            workspace: "kazomi".into(),
            folder: "apps/web".into(),
        },
        json!({ "type": "git-status", "workspace": "kazomi", "folder": "apps/web" }),
    );
    assert_client(
        ClientMessage::GitDiff {
            workspace: "kazomi".into(),
            folder: "".into(),
            path: "src/a.ts".into(),
            staged: true,
        },
        json!({
            "type": "git-diff", "workspace": "kazomi", "folder": "", "path": "src/a.ts",
            "staged": true
        }),
    );
    // A client from before folders existed asks about the root.
    assert_eq!(
        serde_json::from_value::<ClientMessage>(
            json!({ "type": "git-status", "workspace": "kazomi" })
        )
        .unwrap(),
        ClientMessage::GitStatus {
            workspace: "kazomi".into(),
            folder: "".into(),
        },
    );
    assert_server(
        ServerMessage::GitDiff {
            workspace: "kazomi".into(),
            folder: "api".into(),
            path: "main.rs".into(),
            staged: false,
            patch: "+x".into(),
            truncated: false,
        },
        json!({
            "type": "git-diff", "workspace": "kazomi", "folder": "api", "path": "main.rs",
            "staged": false, "patch": "+x", "truncated": false
        }),
    );
}

#[test]
fn client_close_session() {
    assert_client(
        ClientMessage::CloseSession {
            session: "s1".into(),
        },
        json!({ "type": "close-session", "session": "s1" }),
    );
}

#[test]
fn client_edits_a_queued_message() {
    assert_client(
        ClientMessage::ChatEditQueued {
            session: "s1".into(),
            id: "q1".into(),
            text: "run the tests too".into(),
        },
        json!({ "type": "chat-edit-queued", "session": "s1", "id": "q1", "text": "run the tests too" }),
    );
    assert_client(
        ClientMessage::ChatQueuedText {
            session: "s1".into(),
            id: "q1".into(),
        },
        json!({ "type": "chat-queued-text", "session": "s1", "id": "q1" }),
    );
    assert_server(
        ServerMessage::QueuedText {
            session: "s1".into(),
            id: "q1".into(),
            text: "all of it".into(),
        },
        json!({ "type": "queued-text", "session": "s1", "id": "q1", "text": "all of it" }),
    );
}

#[test]
fn client_saved_models() {
    assert_client(
        ClientMessage::ListSavedModels {
            logins: vec![AgentAccount {
                id: "work".into(),
                agent: "claude".into(),
            }],
        },
        json!({ "type": "list-saved-models", "logins": [{ "id": "work", "agent": "claude" }] }),
    );
    assert_client(
        ClientMessage::SetSavedModel {
            agent: "claude".into(),
            account: "work".into(),
            model: Some("fable".into()),
        },
        json!({ "type": "set-saved-model", "agent": "claude", "account": "work", "model": "fable" }),
    );
    assert_client(
        ClientMessage::SetSavedModel {
            agent: "claude".into(),
            account: "work".into(),
            model: None,
        },
        json!({ "type": "set-saved-model", "agent": "claude", "account": "work" }),
    );
    assert_server(
        ServerMessage::SavedModels {
            models: vec![SavedModel {
                agent: "claude".into(),
                account: "work".into(),
                model: Some("claude-opus-4-8[1m]".into()),
                file: "~/.claude-work/settings.json".into(),
                error: None,
            }],
        },
        json!({ "type": "saved-models", "models": [{
            "agent": "claude", "account": "work", "model": "claude-opus-4-8[1m]",
            "file": "~/.claude-work/settings.json",
        }] }),
    );
}

#[test]
fn client_pin_session() {
    assert_client(
        ClientMessage::PinSession {
            session: "s1".into(),
            pinned: true,
        },
        json!({ "type": "pin-session", "session": "s1", "pinned": true }),
    );
}

#[test]
fn client_rename_session() {
    assert_client(
        ClientMessage::RenameSession {
            session: "s1".into(),
            title: "build".into(),
        },
        json!({ "type": "rename-session", "session": "s1", "title": "build" }),
    );
}

#[test]
fn client_update_space_carries_account_bindings() {
    assert_client(
        ClientMessage::UpdateSpace {
            workspace: "kazomi".into(),
            name: None,
            accounts: vec![AgentAccount {
                id: "work".into(),
                agent: "claude".into(),
            }],
            folders: vec!["api".into(), "web".into()],
            root: None,
            instructions: Some("Prefer TypeScript".into()),
            color: None,
        },
        json!({
            "type": "update-space",
            "workspace": "kazomi",
            "accounts": [{ "id": "work", "agent": "claude" }],
            "folders": ["api", "web"],
            "instructions": "Prefer TypeScript"
        }),
    );
}

#[test]
fn server_session_opened() {
    assert_server(
        ServerMessage::SessionOpened {
            workspace: "kazomi".into(),
            session: SessionSummary {
                id: "s1".into(),
                agent: "claude".into(),
                account: "work".into(),
                status: Status::Idle,
                title: None,
                topic: None,
                subagents: Vec::new(),
                activity: None,
                mode: SessionMode::Terminal,
                permission_mode: PermissionMode::Default,
                model: None,
                effort: None,
                context_tokens: None,
                queued: Vec::new(),
                queue_paused: false,
                updated: None,
                pinned: None,
            },
        },
        json!({
            "type": "session-opened",
            "workspace": "kazomi",
            "session": {
                "id": "s1",
                "agent": "claude",
                "account": "work",
                "status": "idle",
                "mode": "terminal",
                "permissionMode": "default"
            }
        }),
    );
}

#[test]
fn client_list_workspaces_is_a_bare_tag() {
    assert_client(
        ClientMessage::ListWorkspaces,
        json!({ "type": "list-workspaces" }),
    );
}

#[test]
fn client_create_space_omits_absent_folders() {
    assert_client(
        ClientMessage::CreateSpace {
            name: "kazomi".into(),
            root: "/w/kazomi".into(),
            agent: "claude".into(),
            account: "personal".into(),
            folders: None,
            accounts: None,
            color: None,
        },
        json!({
            "type": "create-space",
            "name": "kazomi",
            "root": "/w/kazomi",
            "agent": "claude",
            "account": "personal"
        }),
    );
    assert_client(
        ClientMessage::CreateSpace {
            name: "kazomi".into(),
            root: "/w/kazomi".into(),
            agent: "claude".into(),
            account: "personal".into(),
            folders: Some(vec!["api".into(), "web".into()]),
            accounts: None,
            color: None,
        },
        json!({
            "type": "create-space",
            "name": "kazomi",
            "root": "/w/kazomi",
            "agent": "claude",
            "account": "personal",
            "folders": ["api", "web"]
        }),
    );
}

#[test]
fn client_set_keep_awake_mode() {
    assert_client(
        ClientMessage::SetKeepAwakeMode {
            mode: KeepAwakeMode::Always,
        },
        json!({ "type": "set-keep-awake-mode", "mode": "always" }),
    );
}

#[test]
fn client_save_account_nests_provider_config() {
    let mut env = HashMap::new();
    env.insert("CLAUDE_CONFIG_DIR".to_string(), "/x".to_string());
    let mut providers = HashMap::new();
    providers.insert(
        "claude".to_string(),
        ProviderConfig {
            env: Some(env),
            config_dir: Some("/x".into()),
        },
    );
    assert_client(
        ClientMessage::SaveAccount {
            profile: AccountProfile {
                name: "work".into(),
                providers,
            },
        },
        json!({
            "type": "save-account",
            "profile": {
                "name": "work",
                "providers": {
                    "claude": { "env": { "CLAUDE_CONFIG_DIR": "/x" }, "configDir": "/x" }
                }
            }
        }),
    );
}

#[test]
fn client_export_space() {
    assert_client(
        ClientMessage::ExportSpace {
            workspace: "kazomi".into(),
        },
        json!({ "type": "export-space", "workspace": "kazomi" }),
    );
}

#[test]
fn server_space_exported() {
    assert_server(
        ServerMessage::SpaceExported {
            workspace: "kazomi".into(),
            path: "/w/kazomi/soromi.space.json".into(),
        },
        json!({
            "type": "space-exported",
            "workspace": "kazomi",
            "path": "/w/kazomi/soromi.space.json"
        }),
    );
}

#[test]
fn server_status_uses_kebab_status_value() {
    assert_server(
        ServerMessage::Status {
            session: "s1".into(),
            status: Status::WaitingInput,
        },
        json!({ "type": "status", "session": "s1", "status": "waiting-input" }),
    );
}

#[test]
fn server_keep_awake_carries_active_and_mode() {
    assert_server(
        ServerMessage::KeepAwake {
            active: false,
            mode: KeepAwakeMode::Working,
        },
        json!({ "type": "keep-awake", "active": false, "mode": "working" }),
    );
}

#[test]
fn server_workspace_list_and_summary() {
    assert_server(
        ServerMessage::WorkspaceList {
            workspaces: vec![WorkspaceSummary {
                name: "kazomi".into(),
                status: Status::Idle,
                root: "/w/kazomi".into(),
                folders: vec!["api".into()],
                accounts: vec![AgentAccount {
                    id: "personal".into(),
                    agent: "claude".into(),
                }],
                sessions: vec![SessionSummary {
                    id: "s1".into(),
                    agent: "claude".into(),
                    account: "personal".into(),
                    status: Status::Idle,
                    title: Some("build".into()),
                    topic: Some("Fix the login redirect".into()),
                    subagents: vec![SubAgent {
                        id: None,
                        name: "Map v1 to v2".into(),
                        status: Status::Thinking,
                        started_at: Some(1_700_000_000),
                    }],
                    activity: Some("Editing config.ts".into()),
                    mode: SessionMode::Terminal,
                    permission_mode: PermissionMode::Default,
                    model: None,
                    effort: None,
                    context_tokens: Some(120_000),
                    queued: vec![QueuedTurn {
                        id: "q1".into(),
                        text: "then run the tests".into(),
                        cut: false,
                        files: 1,
                    }],
                    queue_paused: true,
                    updated: Some(1_700_000_100),
                    pinned: None,
                }],
                shells: vec![ShellSummary {
                    id: "shell:1".into(),
                    folder: "api".into(),
                    title: "api".into(),
                    opened_by: Some("phone-1".into()),
                }],
                browser_tabs: Vec::new(),
                muted: false,
                instructions: None,
                color: None,
            }],
        },
        json!({
            "type": "workspace-list",
            "workspaces": [{
                "name": "kazomi",
                "status": "idle",
                "root": "/w/kazomi",
                "folders": ["api"],
                "accounts": [{ "id": "personal", "agent": "claude" }],
                "sessions": [{
                    "id": "s1",
                    "agent": "claude",
                    "account": "personal",
                    "status": "idle",
                    "title": "build",
                    "topic": "Fix the login redirect",
                    "subagents": [{ "name": "Map v1 to v2", "status": "thinking", "started_at": 1_700_000_000 }],
                    "activity": "Editing config.ts",
                    "mode": "terminal",
                    "permissionMode": "default",
                    "context_tokens": 120_000,
                    "queued": [{ "id": "q1", "text": "then run the tests", "files": 1 }],
                    "queuePaused": true,
                    "updated": 1_700_000_100
                }],
                "shells": [{ "id": "shell:1", "folder": "api", "title": "api", "openedBy": "phone-1" }]
            }]
        }),
    );
}

#[test]
fn server_dir_listing_renames_entry_type() {
    assert_server(
        ServerMessage::DirListing {
            workspace: "kazomi".into(),
            path: "api".into(),
            entries: vec![
                DirEntry {
                    name: "src".into(),
                    kind: EntryKind::Dir,
                    ignored: false,
                },
                DirEntry {
                    name: "node_modules".into(),
                    kind: EntryKind::Dir,
                    ignored: true,
                },
            ],
        },
        json!({
            "type": "dir-listing",
            "workspace": "kazomi",
            "path": "api",
            "entries": [
                { "name": "src", "type": "dir", "ignored": false },
                { "name": "node_modules", "type": "dir", "ignored": true }
            ]
        }),
    );
}

#[test]
fn server_file_content_flags() {
    assert_server(
        ServerMessage::FileContent {
            workspace: "kazomi".into(),
            path: "api/x.ts".into(),
            content: "contents".into(),
            truncated: false,
            binary: false,
            image: None,
        },
        json!({
            "type": "file-content",
            "workspace": "kazomi",
            "path": "api/x.ts",
            "content": "contents",
            "truncated": false,
            "binary": false
        }),
    );
    // A picture says what kind it is; its content is the bytes in base64.
    assert_server(
        ServerMessage::FileContent {
            workspace: "kazomi".into(),
            path: "logo.png".into(),
            content: "iVBORw0".into(),
            truncated: false,
            binary: false,
            image: Some("image/png".into()),
        },
        json!({
            "type": "file-content", "workspace": "kazomi", "path": "logo.png",
            "content": "iVBORw0", "truncated": false, "binary": false, "image": "image/png"
        }),
    );
}

#[test]
fn a_tool_result_carries_its_pictures_only_when_it_has_some() {
    assert_eq!(
        serde_json::to_value(ChatEvent::ToolResult {
            id: "t1".into(),
            ok: true,
            text: "done".into(),
            files: Vec::new(),
        })
        .unwrap(),
        json!({ "kind": "tool-result", "id": "t1", "ok": true, "text": "done" }),
    );
}

#[test]
fn server_workspace_opened_omits_absent_warning() {
    assert_server(
        ServerMessage::WorkspaceOpened {
            workspace: "kazomi".into(),
            warning: None,
        },
        json!({ "type": "workspace-opened", "workspace": "kazomi" }),
    );
    assert_server(
        ServerMessage::WorkspaceOpened {
            workspace: "kazomi".into(),
            warning: Some("no profile".into()),
        },
        json!({ "type": "workspace-opened", "workspace": "kazomi", "warning": "no profile" }),
    );
}

#[test]
fn check_update_and_up_to_date_are_bare_tags() {
    assert_client(
        ClientMessage::CheckUpdate,
        json!({ "type": "check-update" }),
    );
    assert_server(ServerMessage::UpToDate, json!({ "type": "up-to-date" }));
}

#[test]
fn server_update_available_omits_absent_notes() {
    assert_server(
        ServerMessage::UpdateAvailable {
            version: "0.2.0".into(),
            url: "https://example.com/v0.2.0".into(),
            notes: None,
        },
        json!({
            "type": "update-available",
            "version": "0.2.0",
            "url": "https://example.com/v0.2.0"
        }),
    );
}

#[test]
fn a_device_is_told_the_relay_it_reaches_the_computer_through() {
    assert_server(
        ServerMessage::Relay {
            url: "wss://relay.example.com".into(),
        },
        json!({ "type": "relay", "url": "wss://relay.example.com" }),
    );
}

#[test]
fn hello_and_welcome_carry_the_protocol_version() {
    assert_client(
        ClientMessage::Hello {
            protocol: 2,
            client_id: "c-1".into(),
            device_name: None,
        },
        json!({ "type": "hello", "protocol": 2, "clientId": "c-1" }),
    );
    // A paired device also says what it is called.
    assert_client(
        ClientMessage::Hello {
            protocol: 4,
            client_id: "c-1".into(),
            device_name: Some("Pixel 9 Pro".into()),
        },
        json!({ "type": "hello", "protocol": 4, "clientId": "c-1", "deviceName": "Pixel 9 Pro" }),
    );
    assert_server(
        ServerMessage::Welcome {
            protocol: 2,
            version: "1.0.0".into(),
            host: None,
        },
        json!({ "type": "welcome", "protocol": 2, "version": "1.0.0" }),
    );
    assert_server(
        ServerMessage::Welcome {
            protocol: 3,
            version: "1.0.0".into(),
            host: Some(HostInfo {
                name: "build-box".into(),
                os: "linux".into(),
                launcher: Launcher::Service,
            }),
        },
        json!({
            "type": "welcome",
            "protocol": 3,
            "version": "1.0.0",
            "host": { "name": "build-box", "os": "linux", "launcher": "service" },
        }),
    );
    assert_server(
        ServerMessage::Incompatible {
            protocol: 2,
            action: IncompatibleAction::UpdateClient,
        },
        json!({ "type": "incompatible", "protocol": 2, "action": "update-client" }),
    );
}

#[test]
fn client_detach_names_the_session() {
    assert_client(
        ClientMessage::Detach {
            session: "s1".into(),
        },
        json!({ "type": "detach", "session": "s1" }),
    );
}

#[test]
fn ping_and_pong_echo_a_nonce() {
    assert_client(
        ClientMessage::Ping { nonce: 7 },
        json!({ "type": "ping", "nonce": 7 }),
    );
    assert_server(
        ServerMessage::Pong { nonce: 7 },
        json!({ "type": "pong", "nonce": 7 }),
    );
}

#[test]
fn chat_delta_appends_by_default_and_flags_a_replace() {
    // The common case (an appended chunk) carries no `replace` key at all.
    assert_server(
        ServerMessage::ChatDelta {
            session: "s1".into(),
            text: "lo".into(),
            replace: false,
        },
        json!({ "type": "chat-delta", "session": "s1", "text": "lo" }),
    );
    assert_server(
        ServerMessage::ChatDelta {
            session: "s1".into(),
            text: String::new(),
            replace: true,
        },
        json!({ "type": "chat-delta", "session": "s1", "text": "", "replace": true }),
    );
}

#[test]
fn session_updates_and_commands_travel_per_session() {
    assert_server(
        ServerMessage::Attached {
            session: "s1".into(),
            slot: 3,
        },
        json!({ "type": "attached", "session": "s1", "slot": 3 }),
    );
    assert_server(
        ServerMessage::SessionCommands {
            session: "s1".into(),
            commands: vec![SlashCommand {
                name: "recap".into(),
                description: Some("Generate a recap".into()),
            }],
        },
        json!({
            "type": "session-commands",
            "session": "s1",
            "commands": [{ "name": "recap", "description": "Generate a recap" }]
        }),
    );
}

#[test]
fn pairing_messages_carry_a_code_and_a_relay() {
    assert_server(
        ServerMessage::DevicePaired {
            device: DeviceSummary {
                id: "d1".into(),
                name: "Phone".into(),
                pairing_code: "soromi://pair#abc".into(),
                connected: false,
                route: None,
            },
        },
        json!({
            "type": "device-paired",
            "device": {
                "id": "d1",
                "name": "Phone",
                "pairingCode": "soromi://pair#abc",
                "connected": false
            }
        }),
    );
    assert_client(
        ClientMessage::SetRemoteConfig {
            config: RemoteConfig {
                relay_url: "wss://relay.example".into(),
                access_key: "secret".into(),
                direct: false,
            },
        },
        json!({
            "type": "set-remote-config",
            "config": { "relayUrl": "wss://relay.example", "accessKey": "secret", "direct": false }
        }),
    );
}

#[test]
fn a_device_is_told_its_direct_routes_and_the_desktop_which_route_it_is_on() {
    assert_server(
        ServerMessage::Routes {
            routes: vec!["ws://192.168.1.20:8318".into()],
        },
        json!({ "type": "routes", "routes": ["ws://192.168.1.20:8318"] }),
    );
    // Turning direct access off is an empty list, which a device takes as "forget them".
    assert_server(
        ServerMessage::Routes { routes: Vec::new() },
        json!({ "type": "routes", "routes": [] }),
    );
    assert_server(
        ServerMessage::DeviceList {
            devices: vec![DeviceSummary {
                id: "d1".into(),
                name: "Phone".into(),
                pairing_code: "soromi://pair#abc".into(),
                connected: true,
                route: Some(DeviceRoute::Direct),
            }],
        },
        json!({
            "type": "device-list",
            "devices": [{
                "id": "d1",
                "name": "Phone",
                "pairingCode": "soromi://pair#abc",
                "connected": true,
                "route": "direct"
            }]
        }),
    );
    // The settings screen is told what was overridden (nothing here) and what an empty field means.
    assert_server(
        ServerMessage::RemoteConfig {
            config: RemoteConfig {
                relay_url: String::new(),
                access_key: String::new(),
                direct: true,
            },
            defaults: RemoteDefaults {
                relay_url: "wss://relay.example".into(),
                access_key: "soromi".into(),
            },
        },
        json!({
            "type": "remote-config",
            "config": { "relayUrl": "", "accessKey": "", "direct": true },
            "defaults": { "relayUrl": "wss://relay.example", "accessKey": "soromi" }
        }),
    );
    // A settings message from before the option existed leaves direct access on.
    let config: RemoteConfig =
        serde_json::from_value(json!({ "relayUrl": "wss://r", "accessKey": "k" })).unwrap();
    assert!(config.direct);
}

#[test]
fn chat_is_numbered_so_a_viewport_can_come_back_to_it() {
    // A returning viewport says how much it holds.
    assert_client(
        ClientMessage::Attach {
            session: "s1".into(),
            chat: Some(ChatCursor {
                log: "a1b2".into(),
                seq: 41,
            }),
        },
        json!({ "type": "attach", "session": "s1", "chat": { "log": "a1b2", "seq": 41 } }),
    );
    assert_server(
        ServerMessage::ChatResumed {
            session: "s1".into(),
        },
        json!({ "type": "chat-resumed", "session": "s1" }),
    );
    assert_server(
        ServerMessage::Chat {
            session: "s1".into(),
            events: vec![ChatEvent::Assistant { text: "hi".into() }],
            seq: 42,
        },
        json!({
            "type": "chat",
            "session": "s1",
            "events": [{ "kind": "assistant", "text": "hi" }],
            "seq": 42
        }),
    );
    assert_server(
        ServerMessage::ChatReset {
            session: "s1".into(),
            log: "c3d4".into(),
            seq: 7,
        },
        json!({ "type": "chat-reset", "session": "s1", "log": "c3d4", "seq": 7 }),
    );
}

#[test]
fn file_bytes_are_left_out_of_chat_and_fetched_by_place() {
    // In a chat event the file is a stub; `deferred` is only written when set.
    assert_server(
        ServerMessage::Chat {
            session: "s1".into(),
            events: vec![ChatEvent::User {
                text: "look".into(),
                files: vec![ChatFile {
                    media_type: "image/png".into(),
                    data: String::new(),
                    filename: Some("shot.png".into()),
                    deferred: true,
                }],
            }],
            seq: 3,
        },
        json!({
            "type": "chat",
            "session": "s1",
            "events": [{
                "kind": "user",
                "text": "look",
                "files": [{
                    "mediaType": "image/png",
                    "data": "",
                    "filename": "shot.png",
                    "deferred": true
                }]
            }],
            "seq": 3
        }),
    );
    assert_client(
        ClientMessage::ChatFetchFile {
            session: "s1".into(),
            log: "c3d4".into(),
            seq: 3,
            index: 0,
        },
        json!({ "type": "chat-fetch-file", "session": "s1", "log": "c3d4", "seq": 3, "index": 0 }),
    );
    assert_server(
        ServerMessage::ChatFileData {
            session: "s1".into(),
            log: "c3d4".into(),
            seq: 3,
            index: 0,
            file: ChatFile {
                media_type: "image/png".into(),
                data: "aGk=".into(),
                filename: None,
                deferred: false,
            },
        },
        json!({
            "type": "chat-file-data",
            "session": "s1",
            "log": "c3d4",
            "seq": 3,
            "index": 0,
            "file": { "mediaType": "image/png", "data": "aGk=" }
        }),
    );
}

#[test]
fn a_terminal_reports_its_size() {
    assert_server(
        ServerMessage::TerminalSize {
            session: "s1".into(),
            cols: 120,
            rows: 40,
        },
        json!({ "type": "terminal-size", "session": "s1", "cols": 120, "rows": 40 }),
    );
}

#[test]
fn pull_requests_travel_with_their_states_spelled_out() {
    assert_server(
        ServerMessage::PullRequests {
            workspace: "kazomi".into(),
            folder: "api".into(),
            repo: Some("kazomi/api".into()),
            viewer: Some("juandl".into()),
            pulls: vec![PullRequestSummary {
                number: 412,
                title: "feat(calendar): bulk reschedule".into(),
                url: "https://github.com/kazomi/api/pull/412".into(),
                author: "marta".into(),
                base: "develop".into(),
                head: "feature/bulk-reschedule".into(),
                additions: 214,
                deletions: 38,
                changed_files: 18,
                draft: false,
                updated_at: 1_764_460_800,
                review: ReviewDecision::ReviewRequired,
                checks: CheckState::Pending,
                merge: MergeState::Mergeable,
                review_requested: true,
                mine: false,
                ticket: Some("BKR-118".into()),
            }],
            error: None,
        },
        json!({
            "type": "pull-requests", "workspace": "kazomi", "folder": "api",
            "repo": "kazomi/api", "viewer": "juandl",
            "pulls": [{
                "number": 412, "title": "feat(calendar): bulk reschedule",
                "url": "https://github.com/kazomi/api/pull/412",
                "author": "marta", "base": "develop", "head": "feature/bulk-reschedule",
                "additions": 214, "deletions": 38, "changedFiles": 18, "draft": false,
                "updatedAt": 1764460800,
                "review": "review-required", "checks": "pending", "merge": "mergeable",
                "reviewRequested": true, "mine": false, "ticket": "BKR-118"
            }]
        }),
    );
    assert_client(
        ClientMessage::PullRequest {
            workspace: "kazomi".into(),
            folder: "".into(),
            number: 412,
        },
        json!({ "type": "pull-request", "workspace": "kazomi", "folder": "", "number": 412 }),
    );
}

#[test]
fn the_review_message_is_asked_set_and_told() {
    assert_client(
        ClientMessage::GetReviewTemplate,
        json!({ "type": "get-review-template" }),
    );
    assert_client(
        ClientMessage::SetReviewTemplate {
            template: "Review {number}".into(),
        },
        json!({ "type": "set-review-template", "template": "Review {number}" }),
    );
    assert_server(
        ServerMessage::ReviewTemplate { template: None },
        json!({ "type": "review-template" }),
    );
    assert_server(
        ServerMessage::ReviewTemplate {
            template: Some("Review {number}".into()),
        },
        json!({ "type": "review-template", "template": "Review {number}" }),
    );
}

#[test]
fn a_picture_is_asked_for_and_comes_as_bytes_or_a_reason() {
    assert_client(
        ClientMessage::FetchImage {
            url: "https://github.com/user-attachments/assets/abc".into(),
        },
        json!({ "type": "fetch-image", "url": "https://github.com/user-attachments/assets/abc" }),
    );
    assert_server(
        ServerMessage::Image {
            url: "https://github.com/user-attachments/assets/abc".into(),
            media_type: Some("image/png".into()),
            data: Some("iVBORw0KGgo=".into()),
            error: None,
        },
        json!({
            "type": "image", "url": "https://github.com/user-attachments/assets/abc",
            "mediaType": "image/png", "data": "iVBORw0KGgo="
        }),
    );
    assert_server(
        ServerMessage::Image {
            url: "https://example.com/x.png".into(),
            media_type: None,
            data: None,
            error: Some("Only pictures on GitHub are fetched this way.".into()),
        },
        json!({
            "type": "image", "url": "https://example.com/x.png",
            "error": "Only pictures on GitHub are fetched this way."
        }),
    );
}

#[test]
fn a_conversation_is_handed_over_moving_or_staying() {
    assert_client(
        ClientMessage::HandOverSession {
            session: "s1".into(),
            account: "work".into(),
            keep: false,
        },
        json!({ "type": "hand-over-session", "session": "s1", "account": "work", "keep": false }),
    );
    assert_eq!(
        serde_json::from_value::<ClientMessage>(
            json!({ "type": "hand-over-session", "session": "s1", "account": "work" })
        )
        .unwrap(),
        ClientMessage::HandOverSession {
            session: "s1".into(),
            account: "work".into(),
            keep: false,
        },
    );
}

#[test]
fn integrations_travel_in_one_shape_for_every_agent() {
    let mut headers = std::collections::BTreeMap::new();
    headers.insert("Authorization".to_string(), "Bearer t0k".to_string());
    assert_client(
        ClientMessage::AddIntegration {
            agent: "claude".into(),
            account: "bookr".into(),
            name: "linear".into(),
            spec: IntegrationSpec {
                transport: IntegrationTransport::Http,
                url: Some("https://mcp.linear.app/mcp".into()),
                headers,
                ..Default::default()
            },
            request: "q0".into(),
        },
        json!({
            "type": "add-integration", "request": "q0", "agent": "claude", "account": "bookr", "name": "linear",
            "spec": {
                "transport": "http", "url": "https://mcp.linear.app/mcp",
                "headers": { "Authorization": "Bearer t0k" }
            }
        }),
    );
    // A local command, and `fresh` left out on a listing.
    assert_eq!(
        serde_json::from_value::<ClientMessage>(json!({
            "type": "list-integrations", "agent": "codex", "account": "personal"
        }))
        .unwrap(),
        ClientMessage::ListIntegrations {
            agent: "codex".into(),
            account: "personal".into(),
            fresh: false,
        },
    );
    let spec: IntegrationSpec = serde_json::from_value(json!({
        "transport": "stdio", "command": "npx", "args": ["-y", "@playwright/mcp@latest"]
    }))
    .unwrap();
    assert_eq!(spec.command.as_deref(), Some("npx"));
    assert_eq!(spec.args, vec!["-y", "@playwright/mcp@latest"]);
    assert!(spec.env.is_empty());

    assert_server(
        ServerMessage::Integrations {
            agent: "claude".into(),
            account: "bookr".into(),
            path: "~/.claude-bookr/.claude.json".into(),
            items: vec![Integration {
                id: "account:linear".into(),
                name: "linear".into(),
                source: "~/.claude-bookr/.claude.json".into(),
                enabled: true,
                status: IntegrationStatus::NeedsLogin,
                url: Some(ShownValue {
                    value: "https://mcp.linear.app/mcp".into(),
                    hidden: false,
                }),
                headers: vec!["Authorization".into()],
                revision: "r1".into(),
                ..Default::default()
            }],
            shared_with: Vec::new(),
            note: None,
            error: None,
        },
        json!({
            "type": "integrations", "agent": "claude", "account": "bookr",
            "path": "~/.claude-bookr/.claude.json",
            "items": [{
                "id": "account:linear", "name": "linear", "scope": "account",
                "source": "~/.claude-bookr/.claude.json", "transport": "http", "enabled": true,
                "status": "needs_login",
                "url": { "value": "https://mcp.linear.app/mcp", "hidden": false },
                "args": [], "headers": ["Authorization"], "env": [], "extras": [], "offIn": [],
                "revision": "r1"
            }]
        }),
    );
    assert_client(
        ClientMessage::EditIntegration {
            agent: "claude".into(),
            account: "bookr".into(),
            name: "pg".into(),
            revision: "r1".into(),
            edit: IntegrationEdit {
                args: Some(vec![
                    IntegrationArgEdit {
                        keep: Some(0),
                        value: None,
                    },
                    IntegrationArgEdit {
                        keep: None,
                        value: Some("--x".into()),
                    },
                ]),
                env: Some(vec![IntegrationValueEdit {
                    name: "TOKEN".into(),
                    value: None,
                }]),
                ..Default::default()
            },
            request: "q1".into(),
        },
        json!({
            "type": "edit-integration", "agent": "claude", "account": "bookr", "name": "pg",
            "revision": "r1", "request": "q1",
            "edit": { "args": [{ "keep": 0 }, { "value": "--x" }], "env": [{ "name": "TOKEN" }] }
        }),
    );
    assert_server(
        ServerMessage::IntegrationChanged {
            request: "q1".into(),
            error: None,
        },
        json!({ "type": "integration-changed", "request": "q1" }),
    );
    assert_server(
        ServerMessage::IntegrationLogin {
            agent: "codex".into(),
            account: "personal".into(),
            name: "linear".into(),
            url: Some("https://mcp.linear.app/authorize?x=1".into()),
            error: None,
        },
        json!({
            "type": "integration-login", "agent": "codex", "account": "personal",
            "name": "linear", "url": "https://mcp.linear.app/authorize?x=1"
        }),
    );
}

#[test]
fn a_finished_sign_in_says_so_with_neither_a_page_nor_a_failure() {
    assert_server(
        ServerMessage::IntegrationLogin {
            agent: "claude".into(),
            account: "bookr".into(),
            name: "linear".into(),
            url: None,
            error: None,
        },
        json!({ "type": "integration-login", "agent": "claude", "account": "bookr", "name": "linear" }),
    );
}

#[test]
fn a_workspace_is_made_with_several_agents_and_a_color() {
    assert_client(
        ClientMessage::CreateSpace {
            name: "bookr".into(),
            root: "/w".into(),
            agent: "claude".into(),
            account: "bookr".into(),
            folders: None,
            accounts: Some(vec![
                AgentAccount {
                    id: "bookr".into(),
                    agent: "claude".into(),
                },
                AgentAccount {
                    id: "personal".into(),
                    agent: "codex".into(),
                },
            ]),
            color: Some("#6b93d6".into()),
        },
        json!({
            "type": "create-space", "name": "bookr", "root": "/w", "agent": "claude",
            "account": "bookr", "color": "#6b93d6",
            "accounts": [
                { "id": "bookr", "agent": "claude" }, { "id": "personal", "agent": "codex" }
            ]
        }),
    );
}

#[test]
fn usage_is_asked_and_told_by_login() {
    assert_eq!(
        serde_json::from_value::<ClientMessage>(json!({ "type": "request-login-usage" })).unwrap(),
        ClientMessage::RequestLoginUsage {
            logins: Vec::new(),
            force: false
        },
    );
    assert_server(
        ServerMessage::LoginUsage {
            logins: vec![LoginUsage {
                account: "bookr".into(),
                agent: "codex".into(),
                signed_in: false,
                usage: None,
            }],
            all: true,
        },
        json!({
            "type": "login-usage", "all": true,
            "logins": [{ "account": "bookr", "agent": "codex", "signedIn": false }]
        }),
    );
}

#[test]
fn one_integration_can_be_copied_by_name() {
    assert_client(
        ClientMessage::CopyIntegrations {
            agent: "codex".into(),
            account: "work".into(),
            from_agent: "claude".into(),
            from_account: "bookr".into(),
            names: Some(vec!["tablepro".into()]),
            request: Some("q1".into()),
        },
        json!({
            "type": "copy-integrations", "agent": "codex", "account": "work",
            "fromAgent": "claude", "fromAccount": "bookr", "names": ["tablepro"], "request": "q1"
        }),
    );
}

#[test]
fn requirements_are_asked_for_and_told_as_the_app_reads_them() {
    let asked: ClientMessage =
        serde_json::from_str(r#"{"type":"install-requirement","id":"revyl","way":"brew"}"#)
            .unwrap();
    assert!(matches!(
        asked,
        ClientMessage::InstallRequirement { id, way } if id == "revyl" && way == "brew"
    ));
    for (text, ok) in [
        (
            r#"{"type":"check-requirements","ids":["revyl","node"]}"#,
            true,
        ),
        (r#"{"type":"sign-in-requirement","id":"revyl"}"#, true),
        (r#"{"type":"cancel-requirement","id":"revyl"}"#, true),
        // A command of the app's own is no way to install anything.
        (
            r#"{"type":"install-requirement","id":"revyl","command":"rm"}"#,
            false,
        ),
    ] {
        assert_eq!(
            serde_json::from_str::<ClientMessage>(text).is_ok(),
            ok,
            "{text}"
        );
    }

    let step = soromi_protocol::RequirementStep::Page {
        url: "https://example.com".into(),
        code: Some("AB".into()),
    };
    let told = ServerMessage::RequirementStep {
        id: "revyl".into(),
        step,
    };
    assert_eq!(
        serde_json::to_value(&told).unwrap(),
        serde_json::json!({
            "type": "requirement-step",
            "id": "revyl",
            "step": { "state": "page", "url": "https://example.com", "code": "AB" },
        })
    );
    let item = soromi_protocol::Requirement {
        id: "revyl".into(),
        signs_in: true,
        signed_in: Some(false),
        step: Some(soromi_protocol::RequirementStep::Running {
            action: soromi_protocol::RequirementAction::SignIn,
            line: None,
        }),
        ..Default::default()
    };
    let told = serde_json::to_value(ServerMessage::Requirements { items: vec![item] }).unwrap();
    assert_eq!(told["items"][0]["signsIn"], true);
    assert_eq!(told["items"][0]["signedIn"], false);
    assert_eq!(told["items"][0]["step"]["action"], "sign-in");
    assert!(told["items"][0].get("command").is_none());
}
