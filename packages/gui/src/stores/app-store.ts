import { create } from 'zustand'

//Packages
import { repoKey, isRequirementBusy } from '@soromi/client'
import { integrationsKey } from '@soromi/client'
import type { SeenSessions, WorkspaceInfo } from '@soromi/client'

//Types
import type {
  Integration,
  DirEntry,
  GitStatusInfo,
  PullRequestDetail,
  PullRequestSummary,
  Requirement,
  RequirementStep,
} from '@soromi/protocol'

/** Which view the contextual sidebar shows. */
export type SidebarMode = 'files' | 'skills' | 'git' | 'review' | 'terminal' | 'browser'
/** The Explorer's views, in the order its tabs are offered. */
export const SIDEBAR_MODES: SidebarMode[] = [
  'files',
  'skills',
  'git',
  'review',
  'terminal',
  'browser',
]

/** A repository's pull requests as the daemon last told them (`pull-requests`), or why none. */
export type SettingsSection =
  | 'accounts'
  | 'integrations'
  | 'models'
  | 'appearance'
  | 'notifications'
  | 'browser'
  | 'review'
  | 'remote'
  | 'about'

/** A place in the settings: a section, and what of it is open. */
export interface SettingsTarget {
  section: SettingsSection
  /** An account, opened. */
  account?: string
  /** The form for a new account, opened, for this agent. */
  addAccount?: string
  /** An integration, opened, by its key in the directory. */
  integration?: string
}

/** An agent's integrations for an account, as the daemon last listed them. */
export interface IntegrationsState {
  /** The agent's file they live in, for the person's bearings. */
  path: string
  items: Integration[]
  /** Other accounts whose agent reads the same file, so share the list. */
  sharedWith: string[]
  /** Anything worth saying about what was last done (what a copy left out). */
  note?: string
  /** Why they could not be listed or changed. */
  error?: string
  fetchedAt: number
}

/** A sign-in to an integration: started, in the browser (at `url`), finished well (until the
 * list says so itself), or failed. */
export interface IntegrationLoginState {
  state: 'waiting' | 'browser' | 'done' | 'failed'
  url?: string
  error?: string
}

export interface PullsState {
  /** The repository, as `owner/name`, once known. */
  repo?: string
  /** Who the GitHub CLI is signed in as. */
  viewer?: string
  pulls: PullRequestSummary[]
  error?: string
  /** When they came, in Unix seconds. */
  fetchedAt: number
}

/** One pull request in full (`pull-request`), or why it could not be fetched. */
export interface PullDetailState {
  detail?: PullRequestDetail
  error?: string
}

export interface FileContent {
  content: string
  truncated: boolean
  binary: boolean
  /** A picture of this media type: `content` is its bytes in base64 (empty if too large to send). */
  image?: string
}

/** The sidebar's resizable width, clamped and remembered across sessions. */
const SIDEBAR_WIDTH_KEY = 'soromi.sidebarWidth'
const DEFAULT_SIDEBAR_WIDTH = 332
// The rail (58px) and a pane wide enough for a session's name and its reason line.
const MIN_SIDEBAR_WIDTH = 280
const MAX_SIDEBAR_WIDTH = 640
const clampSidebarWidth = (width: number) =>
  Math.max(MIN_SIDEBAR_WIDTH, Math.min(MAX_SIDEBAR_WIDTH, Math.round(width)))
const readSidebarWidth = (): number => {
  try {
    const stored = Number(localStorage.getItem(SIDEBAR_WIDTH_KEY))
    return stored ? clampSidebarWidth(stored) : DEFAULT_SIDEBAR_WIDTH
  } catch {
    return DEFAULT_SIDEBAR_WIDTH
  }
}

/** The right-hand Explorer panel (Files/Skills): its width and open state, both remembered. */
const EXPLORER_WIDTH_KEY = 'soromi.explorerWidth'
const DEFAULT_EXPLORER_WIDTH = 260
const MIN_EXPLORER_WIDTH = 206
const MAX_EXPLORER_WIDTH = 560
const clampExplorerWidth = (width: number) =>
  Math.max(MIN_EXPLORER_WIDTH, Math.min(MAX_EXPLORER_WIDTH, Math.round(width)))
const readExplorerWidth = (): number => {
  try {
    const stored = Number(localStorage.getItem(EXPLORER_WIDTH_KEY))
    return stored ? clampExplorerWidth(stored) : DEFAULT_EXPLORER_WIDTH
  } catch {
    return DEFAULT_EXPLORER_WIDTH
  }
}

/** The docked file / diff panel's width, once the person has dragged its edge; until then it takes
 * a share of the content area (see `DockedPanel`). */
const DOCK_WIDTH_KEY = 'soromi.dockWidth'
export const MIN_DOCK_WIDTH = 440
const readDockWidth = (): number | null => {
  try {
    const stored = Number(localStorage.getItem(DOCK_WIDTH_KEY))
    return stored >= MIN_DOCK_WIDTH ? Math.round(stored) : null
  } catch {
    return null
  }
}

/** The Explorer's width on the Browser tab, kept apart: a page wants far more than a file tree. */
const BROWSER_WIDTH_KEY = 'soromi.browserWidth'
const DEFAULT_BROWSER_WIDTH = 640
const MIN_BROWSER_WIDTH = 320
const MAX_BROWSER_WIDTH = 1400
const clampBrowserWidth = (width: number) =>
  Math.max(MIN_BROWSER_WIDTH, Math.min(MAX_BROWSER_WIDTH, Math.round(width)))
const readBrowserWidth = (): number => {
  try {
    const stored = Number(localStorage.getItem(BROWSER_WIDTH_KEY))
    return stored ? clampBrowserWidth(stored) : DEFAULT_BROWSER_WIDTH
  } catch {
    return DEFAULT_BROWSER_WIDTH
  }
}

const EXPLORER_OPEN_KEY = 'soromi.explorerOpen'
const readExplorerOpen = (): boolean => {
  try {
    return localStorage.getItem(EXPLORER_OPEN_KEY) !== '0'
  } catch {
    return true
  }
}

/** The Explorer's open tabs per workspace, remembered; Files is always among them. */
const EXPLORER_TABS_KEY = 'soromi.explorerTabs'
const tabsOf = (value: unknown): SidebarMode[] | null => {
  if (!Array.isArray(value)) return null
  const tabs = SIDEBAR_MODES.filter((mode) => value.includes(mode))
  return tabs.includes('files') ? tabs : ['files', ...tabs]
}
const readExplorerTabs = (): Record<string, SidebarMode[]> => {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(EXPLORER_TABS_KEY) ?? 'null')
    // An earlier build kept one list for every workspace; that one starts over.
    if (stored && typeof stored === 'object' && !Array.isArray(stored)) {
      const out: Record<string, SidebarMode[]> = {}
      for (const [name, value] of Object.entries(stored as Record<string, unknown>)) {
        const tabs = tabsOf(value)
        if (tabs) out[name] = tabs
      }
      return out
    }
  } catch {}
  return {}
}
const writeExplorerTabs = (tabs: Record<string, SidebarMode[]>): void => {
  try {
    localStorage.setItem(EXPLORER_TABS_KEY, JSON.stringify(tabs))
  } catch {}
}
/** The view each workspace's Explorer was last on, remembered. */
const EXPLORER_MODES_KEY = 'soromi.explorerModes'
const readExplorerModes = (): Record<string, SidebarMode> => {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(EXPLORER_MODES_KEY) ?? 'null')
    if (stored && typeof stored === 'object') {
      const out: Record<string, SidebarMode> = {}
      for (const [name, value] of Object.entries(stored as Record<string, unknown>)) {
        if (SIDEBAR_MODES.includes(value as SidebarMode)) out[name] = value as SidebarMode
      }
      return out
    }
  } catch {}
  return {}
}
const writeExplorerModes = (modes: Record<string, SidebarMode>): void => {
  try {
    localStorage.setItem(EXPLORER_MODES_KEY, JSON.stringify(modes))
  } catch {}
}
/** The tabs a workspace starts with. One array, so a selector returning it stays the same. */
export const FILES_ONLY: SidebarMode[] = ['files']
/** `tabs` with `mode` among them, in the offered order. */
const withTab = (tabs: SidebarMode[], mode: SidebarMode): SidebarMode[] =>
  tabs.includes(mode) ? tabs : SIDEBAR_MODES.filter((one) => one === mode || tabs.includes(one))

/** Light/dark appearance, remembered across sessions (applied as a `so-light` root class). */
export type Theme = 'dark' | 'light'
const THEME_KEY = 'soromi.theme'
const readTheme = (): Theme => {
  try {
    return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark'
  } catch {
    return 'dark'
  }
}
const writeTheme = (theme: Theme): void => {
  try {
    localStorage.setItem(THEME_KEY, theme)
  } catch {}
}

/** The workspace open when the app last closed, restored on launch (falls back to the first). */
const ACTIVE_WORKSPACE_KEY = 'soromi.activeWorkspace'
const readActiveWorkspace = (): string | null => {
  try {
    return localStorage.getItem(ACTIVE_WORKSPACE_KEY)
  } catch {
    return null
  }
}
const writeActiveWorkspace = (name: string | null): void => {
  try {
    if (name === null) localStorage.removeItem(ACTIVE_WORKSPACE_KEY)
    else localStorage.setItem(ACTIVE_WORKSPACE_KEY, name)
  } catch {}
}

/** When this window last had each session in view, remembered across launches: what a session
 * did since is news to it ("Needs you", a finished dot). */
const SEEN_KEY = 'soromi.seenSessions'
const readSeen = (): SeenSessions => {
  try {
    const parsed = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '{}')
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}
// The session in view is marked seen every time it changes, which while its agent works is about
// once a second, and writing the whole record down each time is work for nothing: it is kept once
// it has stopped changing for a moment, and at once if the window is going away first.
const SEEN_SAVE_MS = 2000
let seenToSave: SeenSessions | null = null
let seenSaveTimer: ReturnType<typeof setTimeout> | undefined

function saveSeen(): void {
  clearTimeout(seenSaveTimer)
  seenSaveTimer = undefined
  if (!seenToSave) return
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(seenToSave))
  } catch {}
  seenToSave = null
}

const writeSeen = (seen: SeenSessions): void => {
  seenToSave = seen
  // Not pushed back by each change: a session at work for an hour is still written down as it goes.
  seenSaveTimer ??= setTimeout(saveSeen, SEEN_SAVE_MS)
}

if (typeof window !== 'undefined') window.addEventListener('pagehide', saveSeen)
const nowSeconds = () => Math.floor(Date.now() / 1000)

/** `seen` against a fresh session list: a session met for the first time counts as seen now (what
 * it did before is not news), and closed ones are forgotten. The same object when nothing changed. */
function reconcileSeen(workspaces: WorkspaceInfo[], seen: SeenSessions): SeenSessions {
  const ids = workspaces.flatMap((w) => w.sessions.map((s) => s.id))
  // An empty list says nothing about what was closed (nothing is known yet): keep what is held.
  if (ids.length === 0) return seen
  const now = nowSeconds()
  const next: SeenSessions = {}
  for (const id of ids) next[id] = seen[id] ?? now
  const same = ids.length === Object.keys(seen).length && ids.every((id) => seen[id] !== undefined)
  return same ? seen : next
}

/** Ensures each workspace keeps a valid active session, defaulting to its first tab. */
function reconcileActiveSession(
  workspaces: WorkspaceInfo[],
  current: Record<string, string>,
): Record<string, string> {
  const next: Record<string, string> = {}
  for (const w of workspaces) {
    const ids = w.sessions.map((s) => s.id)
    const chosen = current[w.name]
    next[w.name] = chosen && ids.includes(chosen) ? chosen : (ids[0] ?? '')
  }
  return next
}

/**
 * A view layered on top of the persistent workspace base. Overlays are pushed/popped as a
 * stack; the terminal underneath is never unmounted, so it keeps running.
 */
export type Overlay =
  | { id: string; type: 'file'; workspace: string; path: string; content: FileContent | null }
  | {
      id: string
      type: 'diff'
      workspace: string
      /** The repository the file is in: a folder of the workspace, `''` for its root. */
      folder: string
      path: string
      staged: boolean
      /** The unified diff, or null while it's being fetched. */
      patch: string | null
      truncated: boolean
    }
  | {
      id: string
      type: 'agent'
      /** The session the background agent works for, and its id there (`SubAgent.id`). */
      session: string
      agent: string
      /** What it is called, kept for when it has stopped and left the session's list. */
      name: string
    }
  | { id: string; type: 'create-space' }
  | { id: string; type: 'settings'; at?: SettingsTarget }
  | { id: string; type: 'workspace-settings'; workspace: string }
  | { id: string; type: 'conversations'; workspace: string }

/**
 * How much an overlay covers. `full` covers the whole shell (rail + sidebar + content) for
 * app-wide screens; `content` covers only the workspace content, keeping the rail/sidebar
 * visible so it reads as workspace-scoped.
 */
export function overlayScope(overlay: Overlay): 'full' | 'content' {
  // `file`, `diff` and `agent` dock beside the chat (content scope); the rest cover the whole shell.
  return overlay.type === 'file' || overlay.type === 'diff' || overlay.type === 'agent'
    ? 'content'
    : 'full'
}

/**
 * Per-viewport navigation state: which workspace/tab is active, the overlay stack, the file
 * tree, and the transient banners. Daemon-mirrored data lives in `useClientStore`; this store
 * is the desktop shell's own, so a different shell (e.g. web) can navigate its own way.
 */
interface UiState {
  active: string | null
  /** The active tab (session id) per workspace. */
  activeSession: Record<string, string>
  overlays: Overlay[]
  /** Directory listings kept per workspace, then keyed by relative path. */
  treeListings: Record<string, Record<string, DirEntry[]>>
  treeExpanded: Record<string, Record<string, boolean>>
  /** The git working-tree status per workspace (read-only source-control view). */
  /** Git status per repository, by `repoKey(workspace, folder)`. */
  gitStatus: Record<string, GitStatusInfo>
  /** The folder whose repository the Git tab shows, per workspace (`''`, the root, until chosen). */
  gitFolder: Record<string, string>
  /** The folders of each workspace that are repositories, as the daemon last listed them. */
  gitRepos: Record<string, string[]>
  /** Pull requests per repository, by `repoKey(workspace, folder)`. */
  pulls: Record<string, PullsState>
  /** Pull requests in full, by `repoKey(workspace, folder)#number`. */
  pullDetails: Record<string, PullDetailState>
  /** A first message for the session about to be opened in a workspace, by workspace name: put
   * in its composer when the daemon says which session it is, not sent. Forgotten if no session
   * opens soon. */
  pendingDrafts: Record<string, { text: string; at: number }>
  /** Each agent's integrations for an account, by `integrationsKey(agent, account)`. */
  integrations: Record<string, IntegrationsState>
  /** How adding or editing an integration went, by the request it was asked with. */
  integrationChanges: Record<string, { error?: string }>
  /** What integrations need on the machine, by id, as the daemon last said; and how what was asked
   * of each is going, or ended. */
  requirements: Record<string, Requirement>
  requirementSteps: Record<string, RequirementStep>
  /** Sign-ins to integrations under way, by `integrationsKey(agent, account)#name`. */
  integrationLogins: Record<string, IntegrationLoginState>
  /** The shell this window shows in each workspace's Terminal tab. The list itself is the daemon's
   * (`workspace.shells`), the same on every device; which one is in front is this window's own. */
  activeShell: Record<string, string>
  /** The Browser tab in front, per workspace: this window's own, as the terminal's is. */
  activeBrowserTab: Record<string, string>
  sidebarMode: SidebarMode
  /** The Explorer's open tabs per workspace, in the order they are offered; Files is always
   * open. A workspace not in it has Files alone. */
  explorerTabs: Record<string, SidebarMode[]>
  /** The view each workspace's Explorer is on; `sidebarMode` is the active workspace's. */
  sidebarModes: Record<string, SidebarMode>
  /** Light/dark appearance (persisted; applied as a `so-light` root class). */
  theme: Theme
  /** The left (workspaces) sidebar width in px (draggable, persisted). */
  sidebarWidth: number
  /** The right Explorer panel: whether it's open, and its width in px (both persisted). */
  explorerOpen: boolean
  explorerWidth: number
  /** The docked file / diff panel's width in px, once dragged; `null` for its default share. */
  dockWidth: number | null
  browserWidth: number
  /** Workspaces that finished while you weren't looking at them (per-viewer "needs review"). */
  needsReview: Record<string, boolean>
  /** Last-seen aggregate status per workspace, to detect the transition into "finished". */
  lastStatus: Record<string, string>
  /** When this window last had each session in view (persisted): a turn that ended since then
   * makes it "finished" and lists it under "Needs you". */
  seen: SeenSessions
  notice: string | null
  error: string | null
  select: (name: string) => void
  /** Re-derive `needsReview` from fresh statuses: a workspace that just became `done` while it is
   * not the active one needs review; opening it (via `select`) clears it. */
  applyStatuses: (workspaces: WorkspaceInfo[]) => void
  selectSession: (workspace: string, session: string) => void
  /** Marks sessions seen now, or at their latest change if that is later (another clock). */
  markSeen: (sessions: { id: string; updated?: number }[]) => void
  /** Re-derive active workspace/tab against a fresh workspace list from the daemon. */
  reconcile: (workspaces: WorkspaceInfo[]) => void
  openFile: (workspace: string, path: string) => void
  /** Open a background agent's log in the docked panel (filled as the daemon streams it). */
  openAgent: (session: string, agent: string, name: string) => void
  /** Open a file's git diff in the docked panel (patch fetched, then filled by `setDiffPatch`). */
  openDiff: (workspace: string, folder: string, path: string, staged: boolean) => void
  setGitStatus: (workspace: string, folder: string, status: GitStatusInfo, repos: string[]) => void
  setPullRequests: (
    workspace: string,
    folder: string,
    pulls: PullRequestSummary[],
    repo?: string,
    viewer?: string,
    error?: string,
  ) => void
  setPullRequest: (
    workspace: string,
    folder: string,
    number: number,
    detail?: PullRequestDetail,
    error?: string,
  ) => void
  /** Keeps `text` for the next session opened in `workspace` (see `pendingDrafts`). */
  setPendingDraft: (workspace: string, text: string) => void
  setIntegrations: (
    agent: string,
    account: string,
    state: Omit<IntegrationsState, 'fetchedAt'>,
  ) => void
  /** Notes how a change went; `null` forgets it. */
  setIntegrationChange: (request: string, outcome: { error?: string } | null) => void
  setRequirements: (items: Requirement[]) => void
  setRequirementStep: (id: string, step: RequirementStep) => void
  /** Notes a sign-in's step; `null` forgets it. */
  setIntegrationLogin: (
    agent: string,
    account: string,
    name: string,
    login: IntegrationLoginState | null,
  ) => void
  /** Forgets every sign-in under way: on a reconnect, the daemon no longer follows them. */
  clearIntegrationLogins: () => void
  /** The text kept for a session now opened in `workspace`, if one was and it is recent. */
  takePendingDraft: (workspace: string) => string | null
  /** Shows another of the workspace's repositories in the Git tab. */
  selectGitFolder: (workspace: string, folder: string) => void
  setDiffPatch: (
    workspace: string,
    folder: string,
    path: string,
    staged: boolean,
    patch: string,
    truncated: boolean,
  ) => void
  /** Add a shell terminal rooted at `folder` and make it active; returns its new PTY id. */
  selectShell: (workspace: string, id: string) => void
  selectBrowserTab: (workspace: string, id: string) => void
  openCreateSpace: () => void
  openSettings: () => void
  /** The settings at a place in them. */
  openSettingsAt: (at: SettingsTarget) => void
  openWorkspaceSettings: (workspace: string) => void
  /** A workspace's earlier conversations, to carry one on in a tab. */
  openConversations: (workspace: string) => void
  popOverlay: () => void
  closeOverlays: () => void
  setFileContent: (workspace: string, path: string, content: FileContent) => void
  setListing: (workspace: string, path: string, entries: DirEntry[]) => void
  /** Drops a workspace's cached tree, so it re-fetches (e.g. after its folders changed). */
  resetTree: (workspace: string) => void
  /** Forgets a path that was moved to the Trash: its parent re-lists, and its open file closes. */
  pathTrashed: (workspace: string, path: string) => void
  toggleTreeNode: (workspace: string, path: string) => void
  /** Shows a view, opening its tab if it is not open. */
  setSidebarMode: (mode: SidebarMode) => void
  /** Closes a tab; Files stays. Closing the one on screen shows Files. */
  closeExplorerTab: (mode: SidebarMode) => void
  setTheme: (theme: Theme) => void
  toggleTheme: () => void
  setSidebarWidth: (width: number) => void
  setExplorerOpen: (open: boolean) => void
  setExplorerWidth: (width: number) => void
  setDockWidth: (width: number) => void
  setBrowserWidth: (width: number) => void
  setNotice: (notice: string | null) => void
  setError: (error: string | null) => void
}

// A panel's width is set on every move of the pointer while its edge is dragged, and writing each
// one down would block the drag on the disk. Each is kept once it has stopped changing, and at
// once if the window is going away first.
const WIDTH_SAVE_MS = 250
const widthsToSave = new Map<string, number>()
let widthSaveTimer: ReturnType<typeof setTimeout> | undefined

function saveWidths(): void {
  clearTimeout(widthSaveTimer)
  widthSaveTimer = undefined
  for (const [key, width] of widthsToSave) {
    try {
      localStorage.setItem(key, String(width))
    } catch {
      // Not kept: it still applies until the app closes.
    }
  }
  widthsToSave.clear()
}

function saveWidthSoon(key: string, width: number): void {
  widthsToSave.set(key, width)
  clearTimeout(widthSaveTimer)
  widthSaveTimer = setTimeout(saveWidths, WIDTH_SAVE_MS)
}

if (typeof window !== 'undefined') window.addEventListener('pagehide', saveWidths)

export const useAppStore = create<UiState>()((set, get) => ({
  active: readActiveWorkspace(),
  activeSession: {},
  overlays: [],
  treeListings: {},
  treeExpanded: {},
  gitStatus: {},
  gitFolder: {},
  gitRepos: {},
  pulls: {},
  pullDetails: {},
  pendingDrafts: {},
  integrations: {},
  integrationLogins: {},
  integrationChanges: {},
  requirements: {},
  requirementSteps: {},
  activeShell: {},
  activeBrowserTab: {},
  sidebarMode: readExplorerModes()[readActiveWorkspace() ?? ''] ?? 'files',
  explorerTabs: readExplorerTabs(),
  sidebarModes: readExplorerModes(),
  theme: readTheme(),
  sidebarWidth: readSidebarWidth(),
  explorerOpen: readExplorerOpen(),
  explorerWidth: readExplorerWidth(),
  dockWidth: readDockWidth(),
  browserWidth: readBrowserWidth(),
  needsReview: {},
  lastStatus: {},
  seen: readSeen(),
  notice: null,
  error: null,
  select: (name) =>
    set((state) => {
      writeActiveWorkspace(name)
      const { [name]: _seen, ...needsReview } = state.needsReview
      return {
        active: name,
        error: null,
        overlays: [],
        needsReview,
        // Each workspace keeps its own Explorer view.
        sidebarMode: state.sidebarModes[name] ?? 'files',
      }
    }),
  applyStatuses: (workspaces) =>
    set((state) => {
      const needsReview = { ...state.needsReview }
      const lastStatus: Record<string, string> = {}

      for (const workspace of workspaces) {
        const previous = state.lastStatus[workspace.name]
        // Only a transition we actually observed (idle -> done) counts. The first snapshot after
        // launch/reconnect has no prior status, so a workspace already sitting at `done` (it
        // finished before we connected) is not treated as fresh, no phantom "needs review".
        const became = previous !== undefined && previous !== 'done' && workspace.status === 'done'

        if (became && workspace.name !== state.active) needsReview[workspace.name] = true
        // A finished workspace stays "needs review" until you open it (see `select`) or it starts
        // working again. Going quiet (done -> idle) must not silently clear the flag.
        if (workspace.status !== 'done' && workspace.status !== 'idle')
          delete needsReview[workspace.name]
        lastStatus[workspace.name] = workspace.status
      }

      return { needsReview, lastStatus }
    }),
  selectSession: (workspace, session) =>
    set((state) => ({ activeSession: { ...state.activeSession, [workspace]: session } })),
  markSeen: (sessions) =>
    set((state) => {
      const now = nowSeconds()
      let seen = state.seen
      for (const { id, updated } of sessions) {
        const at = Math.max(now, updated ?? 0)
        if ((seen[id] ?? 0) >= at) continue
        if (seen === state.seen) seen = { ...state.seen }
        seen[id] = at
      }
      if (seen === state.seen) return state
      writeSeen(seen)
      return { seen }
    }),
  reconcile: (workspaces) =>
    set((state) => {
      const activeSession = reconcileActiveSession(workspaces, state.activeSession)
      const seen = reconcileSeen(workspaces, state.seen)
      if (seen !== state.seen) writeSeen(seen)
      // Keep the restored/selected workspace if it still exists; otherwise fall back to the first.
      const stillActive = state.active !== null && workspaces.some((w) => w.name === state.active)
      if (stillActive) return { activeSession, seen }

      const next = workspaces[0]?.name ?? null
      writeActiveWorkspace(next)

      return { activeSession, seen, active: next, overlays: [] }
    }),
  openFile: (workspace, path) =>
    set((state) => {
      const entry: Overlay = {
        id: crypto.randomUUID(),
        type: 'file',
        workspace,
        path,
        content: null,
      }
      const top = state.overlays.at(-1)
      const overlays =
        top?.type === 'file' ? [...state.overlays.slice(0, -1), entry] : [...state.overlays, entry]
      return { overlays }
    }),
  openAgent: (session, agent, name) =>
    set((state) => {
      const entry: Overlay = { id: crypto.randomUUID(), type: 'agent', session, agent, name }
      // In place of a docked panel already up, so moving between agents doesn't stack them.
      const top = state.overlays.at(-1)
      const docked = top && overlayScope(top) === 'content'
      return {
        overlays: docked ? [...state.overlays.slice(0, -1), entry] : [...state.overlays, entry],
      }
    }),
  openDiff: (workspace, folder, path, staged) =>
    set((state) => {
      const entry: Overlay = {
        id: crypto.randomUUID(),
        type: 'diff',
        workspace,
        folder,
        path,
        staged,
        patch: null,
        truncated: false,
      }
      // Replace the top if it's already a diff/file panel, so switching files doesn't stack overlays.
      const top = state.overlays.at(-1)
      const overlays =
        top?.type === 'diff' || top?.type === 'file'
          ? [...state.overlays.slice(0, -1), entry]
          : [...state.overlays, entry]
      return { overlays }
    }),
  setPullRequests: (workspace, folder, pulls, repo, viewer, error) =>
    set((state) => ({
      pulls: {
        ...state.pulls,
        [repoKey(workspace, folder)]: {
          repo,
          viewer,
          pulls,
          error,
          fetchedAt: Math.floor(Date.now() / 1000),
        },
      },
    })),
  setPullRequest: (workspace, folder, number, detail, error) =>
    set((state) => ({
      pullDetails: {
        ...state.pullDetails,
        [`${repoKey(workspace, folder)}#${number}`]: { detail, error },
      },
    })),
  setIntegrations: (agent, account, state) =>
    set((current) => {
      const key = integrationsKey(agent, account)
      // A list arriving settles the sign-ins that ended under it; the ones still going stay,
      // since the daemon says when they end (lists come for other reasons meanwhile).
      const integrationLogins = Object.fromEntries(
        Object.entries(current.integrationLogins).filter(
          ([at, login]) =>
            !at.startsWith(`${key}#`) || login.state === 'waiting' || login.state === 'browser',
        ),
      )
      const fetchedAt = Math.floor(Date.now() / 1000)
      // Accounts that read the same file have the same list.
      const everyone = [account, ...state.sharedWith]
      const shared = Object.fromEntries(
        everyone.map((one) => [
          integrationsKey(agent, one),
          { ...state, sharedWith: everyone.filter((other) => other !== one), fetchedAt },
        ]),
      )
      return {
        integrations: { ...current.integrations, ...shared },
        integrationLogins,
      }
    }),
  setIntegrationLogin: (agent, account, name, login) =>
    set((current) => {
      const at = `${integrationsKey(agent, account)}#${name}`
      const { [at]: _gone, ...rest } = current.integrationLogins
      return { integrationLogins: login ? { ...rest, [at]: login } : rest }
    }),
  clearIntegrationLogins: () => set({ integrationLogins: {} }),
  setRequirements: (items) =>
    set((current) => {
      const requirementSteps = { ...current.requirementSteps }
      for (const { id, step } of items) {
        // One going on, from before this window was told of it, is picked up where it is; and one
        // that ended while it was not told is over.
        if (step) requirementSteps[id] = step
        else if (isRequirementBusy(requirementSteps[id])) delete requirementSteps[id]
      }
      return {
        requirements: {
          ...current.requirements,
          ...Object.fromEntries(items.map((one) => [one.id, one])),
        },
        requirementSteps,
      }
    }),
  setRequirementStep: (id, step) =>
    set((current) => ({ requirementSteps: { ...current.requirementSteps, [id]: step } })),
  setIntegrationChange: (request, outcome) =>
    set((current) => {
      const { [request]: _gone, ...rest } = current.integrationChanges
      return { integrationChanges: outcome ? { ...rest, [request]: outcome } : rest }
    }),
  setPendingDraft: (workspace, text) =>
    set((state) => ({
      pendingDrafts: { ...state.pendingDrafts, [workspace]: { text, at: Date.now() } },
    })),
  takePendingDraft: (workspace) => {
    const pending = get().pendingDrafts[workspace]
    if (!pending) return null
    set((state) => {
      const { [workspace]: _taken, ...pendingDrafts } = state.pendingDrafts
      return { pendingDrafts }
    })
    // A session that took longer than this to open is not the one the draft was for.
    return Date.now() - pending.at < 15_000 ? pending.text : null
  },
  setGitStatus: (workspace, folder, status, repos) =>
    set((state) => ({
      gitStatus: { ...state.gitStatus, [repoKey(workspace, folder)]: status },
      gitRepos: { ...state.gitRepos, [workspace]: repos },
    })),
  selectGitFolder: (workspace, folder) =>
    set((state) => ({ gitFolder: { ...state.gitFolder, [workspace]: folder } })),
  selectShell: (workspace, id) =>
    set((state) => ({ activeShell: { ...state.activeShell, [workspace]: id } })),
  selectBrowserTab: (workspace, id) =>
    set((state) => ({ activeBrowserTab: { ...state.activeBrowserTab, [workspace]: id } })),
  setDiffPatch: (workspace, folder, path, staged, patch, truncated) =>
    set((state) => ({
      overlays: state.overlays.map((o) =>
        o.type === 'diff' &&
        o.workspace === workspace &&
        o.folder === folder &&
        o.path === path &&
        o.staged === staged
          ? { ...o, patch, truncated }
          : o,
      ),
    })),
  openCreateSpace: () =>
    set((state) => {
      if (state.active === null) return {}
      if (state.overlays.at(-1)?.type === 'create-space') return {}
      const entry: Overlay = { id: crypto.randomUUID(), type: 'create-space' }
      return { overlays: [...state.overlays, entry], error: null }
    }),
  openSettings: () =>
    set((state) => {
      if (state.overlays.at(-1)?.type === 'settings') return {}
      return { overlays: [...state.overlays, { id: crypto.randomUUID(), type: 'settings' }] }
    }),
  openSettingsAt: (at) =>
    set((state) => {
      const rest =
        state.overlays.at(-1)?.type === 'settings' ? state.overlays.slice(0, -1) : state.overlays
      return { overlays: [...rest, { id: crypto.randomUUID(), type: 'settings', at }] }
    }),
  openWorkspaceSettings: (workspace) =>
    set((state) => {
      const top = state.overlays.at(-1)
      if (top?.type === 'workspace-settings' && top.workspace === workspace) return {}
      return {
        overlays: [
          ...state.overlays,
          { id: crypto.randomUUID(), type: 'workspace-settings', workspace },
        ],
      }
    }),
  openConversations: (workspace) =>
    set((state) => {
      const top = state.overlays.at(-1)
      if (top?.type === 'conversations' && top.workspace === workspace) return {}
      return {
        overlays: [
          ...state.overlays,
          { id: crypto.randomUUID(), type: 'conversations', workspace },
        ],
      }
    }),
  popOverlay: () => set((state) => ({ overlays: state.overlays.slice(0, -1) })),
  closeOverlays: () => set({ overlays: [] }),
  setFileContent: (workspace, path, content) =>
    set((state) => ({
      overlays: state.overlays.map((o) =>
        o.type === 'file' && o.workspace === workspace && o.path === path ? { ...o, content } : o,
      ),
    })),
  setListing: (workspace, path, entries) =>
    set((state) => {
      const treeListings = {
        ...state.treeListings,
        [workspace]: { ...state.treeListings[workspace], [path]: entries },
      }
      // On the first root listing, expand the first folder by default. Skipped once the user has
      // touched any node (expanded state is non-empty), so a manual collapse sticks.
      if (path === '' && Object.keys(state.treeExpanded[workspace] ?? {}).length === 0) {
        const first = entries.find((e) => e.type === 'dir')
        if (first) {
          return {
            treeListings,
            treeExpanded: { ...state.treeExpanded, [workspace]: { [first.name]: true } },
          }
        }
      }
      return { treeListings }
    }),
  resetTree: (workspace) =>
    set((state) => {
      const { [workspace]: _l, ...treeListings } = state.treeListings
      const { [workspace]: _e, ...treeExpanded } = state.treeExpanded
      return { treeListings, treeExpanded }
    }),
  pathTrashed: (workspace, path) =>
    set((state) => {
      const gone = (p: string) => p === path || p.startsWith(`${path}/`)
      const parent = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''
      const without = <T>(record: Record<string, T> | undefined, drop: (p: string) => boolean) =>
        Object.fromEntries(Object.entries(record ?? {}).filter(([p]) => !drop(p)))
      return {
        // Dropping the parent's listing makes the tree fetch it again, now without the path.
        treeListings: {
          ...state.treeListings,
          [workspace]: without(state.treeListings[workspace], (p) => p === parent || gone(p)),
        },
        treeExpanded: {
          ...state.treeExpanded,
          [workspace]: without(state.treeExpanded[workspace], gone),
        },
        overlays: state.overlays.filter(
          (o) => !(o.type === 'file' && o.workspace === workspace && gone(o.path)),
        ),
      }
    }),
  toggleTreeNode: (workspace, path) =>
    set((state) => {
      const current = state.treeExpanded[workspace] ?? {}
      return {
        treeExpanded: {
          ...state.treeExpanded,
          [workspace]: { ...current, [path]: !current[path] },
        },
      }
    }),
  setSidebarMode: (sidebarMode) =>
    set((state) => {
      const name = state.active ?? ''
      const open = state.explorerTabs[name] ?? FILES_ONLY
      const tabs = withTab(open, sidebarMode)
      const explorerTabs =
        tabs === open ? state.explorerTabs : { ...state.explorerTabs, [name]: tabs }
      if (explorerTabs !== state.explorerTabs) writeExplorerTabs(explorerTabs)
      const sidebarModes = { ...state.sidebarModes, [name]: sidebarMode }
      writeExplorerModes(sidebarModes)
      return { sidebarMode, explorerTabs, sidebarModes }
    }),
  closeExplorerTab: (mode) =>
    set((state) => {
      const name = state.active ?? ''
      const open = state.explorerTabs[name] ?? FILES_ONLY
      if (mode === 'files' || !open.includes(mode)) return state
      const explorerTabs = { ...state.explorerTabs, [name]: open.filter((one) => one !== mode) }
      writeExplorerTabs(explorerTabs)
      if (state.sidebarMode !== mode) return { explorerTabs }
      const sidebarModes = { ...state.sidebarModes, [name]: 'files' as SidebarMode }
      writeExplorerModes(sidebarModes)
      return { explorerTabs, sidebarMode: 'files', sidebarModes }
    }),
  setTheme: (theme) => {
    writeTheme(theme)
    set({ theme })
  },
  toggleTheme: () =>
    set((state) => {
      const theme: Theme = state.theme === 'light' ? 'dark' : 'light'
      writeTheme(theme)
      return { theme }
    }),
  setSidebarWidth: (width) => {
    const sidebarWidth = clampSidebarWidth(width)
    saveWidthSoon(SIDEBAR_WIDTH_KEY, sidebarWidth)
    set({ sidebarWidth })
  },
  setExplorerOpen: (explorerOpen) => {
    try {
      localStorage.setItem(EXPLORER_OPEN_KEY, explorerOpen ? '1' : '0')
    } catch {}
    set({ explorerOpen })
  },
  setBrowserWidth: (width) => {
    const browserWidth = clampBrowserWidth(width)
    saveWidthSoon(BROWSER_WIDTH_KEY, browserWidth)
    set({ browserWidth })
  },
  setDockWidth: (width) => {
    const dockWidth = Math.max(MIN_DOCK_WIDTH, Math.round(width))
    saveWidthSoon(DOCK_WIDTH_KEY, dockWidth)
    set({ dockWidth })
  },
  setExplorerWidth: (width) => {
    const explorerWidth = clampExplorerWidth(width)
    saveWidthSoon(EXPLORER_WIDTH_KEY, explorerWidth)
    set({ explorerWidth })
  },
  setNotice: (notice) => set({ notice }),
  setError: (error) => set({ error }),
}))
