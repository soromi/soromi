# @soromi/desktop — Soromi desktop app (Electron)

The native desktop shell. It renders the shared frontend (`packages/gui`) and drives the Rust daemon
(`crates/daemon`). Built with Electron Forge + Vite + TypeScript.

## Architecture

The Electron main process is Node, so it can't run the Rust daemon in-process. Instead the shell
**spawns the standalone `soromi-daemon` binary as a child**, on a free port (`SOROMI_PORT`), and
connects the renderer to it over a WebSocket. Everything — sessions, agents, transcripts,
notifications, keep-awake, relay, pairing — lives in the daemon; the shell is a thin native host.

- **`src/main.ts`** — orchestration only; each concern is a module under `src/shell/`:
  - `daemon.ts` — spawns/owns the daemon (free port, login-shell PATH, readiness, teardown).
  - `window.ts` — the main window (macOS `hiddenInset` traffic lights, hide-on-close, drag regions).
  - `serve.ts` — serves the gui build over an `app://` scheme (dev: the gui dev server).
  - `ipc.ts` — the IPC handlers the renderer's host layer calls.
  - `notifications.ts` — native OS banners with the app identity + click-to-focus.
  - `single-instance.ts`, `lifecycle.ts`, `paths.ts` — the lock, the quit flag, path/env constants.
- **`src/preload.ts`** — exposes `window.__SOROMI_DAEMON_URL__` / `__SOROMI_VERSION__` and the
  `window.__SOROMI_ELECTRON__` bridge that `packages/gui/src/lib/host.ts` routes to.

Notifications and window focus are wired to the daemon over the protocol (`NotificationsNative`,
`SetFocused`, `Notify`), so agent banners carry the Soromi icon and are muted while the app is focused.

## Run it

```bash
# Build the daemon + gui, then launch (Forge dev).
pnpm --filter @soromi/desktop dev

# Or with gui hot-reload: run the gui dev server in one terminal…
# (the shell hands the renderer the daemon's address and local token, so nothing to set)
pnpm --filter @soromi/gui dev
# …and the shell pointed at it in another:
pnpm --filter @soromi/desktop build:daemon
SOROMI_DEV=1 pnpm --filter @soromi/desktop start
```

## Build a bundle

```bash
pnpm --filter @soromi/desktop package   # -> apps/desktop/out/…/Soromi.app
pnpm --filter @soromi/desktop make      # installers (zip/deb/rpm/squirrel)
```

The release daemon and the gui dist are bundled into `Contents/Resources` (see `forge.config.ts`).

## Build a release (signed and notarized)

From the repository root:

```bash
pnpm build:desktop:mac                    # macOS: signed, notarized, checked, zipped
pnpm build:desktop:linux [--arch x64|arm64|all]   # Linux: .deb and .rpm, built in Docker
```

`build:desktop:mac` (`scripts/build.mjs desktop mac`) builds the protocol types, then runs this
package's `make`: the release daemon, the gui, and Forge, which signs every file of the app with the
**Developer ID Application** certificate in the login keychain (`osxSign`) and notarizes it
(`osxNotarize`). It then checks the result (`spctl -a -t exec -vvv` and `xcrun stapler validate`)
and writes `out/release/Soromi-<version>-macos-arm64.zip` with its `.sha256` beside it. The app
itself is at `apps/desktop/out/Soromi-darwin-arm64/Soromi.app`.

- **Notarizing** uses `APPLE_ID`, `APPLE_PASSWORD` (an app-specific password) and `APPLE_TEAM_ID`
  when they are set (CI), and otherwise the `soromi-notary` keychain profile, made once with
  `xcrun notarytool store-credentials soromi-notary`. Without a Developer ID certificate the build
  is made unsigned, and says so.
- **It takes 10 to 15 minutes**, most of it signing: each of the app's files is signed with a
  timestamp from Apple's server, then the zip waits for the notary service.
- **"Failed to codesign your application with code: 1"**, with the check after it showing the
  app still `Signature=adhoc`, has been intermittent: the same build signed on a second or third
  try, with nothing changed. Try again first. To see which file and why, run the package's build
  with the signer's log on:
  `DEBUG='electron-osx-sign*' pnpm --filter @soromi/desktop make`. A quick check that the
  certificate, keychain and timestamp server work is to sign a copy of any binary with
  `codesign --force --options runtime --timestamp --sign "Developer ID Application: …" <file>`.
- **Replacing an installed app**: quit Soromi with Cmd+Q first. The app starts its own daemon and
  stops it on quit, so the new build's daemon only runs once the old app has fully quit.
