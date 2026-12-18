import type { AgentOption, FoundSession, SessionBucket, SessionGroup } from '@soromi/core'
import type { SessionMode, SessionSummary, Status, WorkspaceSummary } from '@soromi/protocol'

//Type
import type { SessionsView } from '@/states/preferences/preferences.state.type'

/** One workspace as a list section: its sessions when it is open, none when it is folded away. */
export type SessionSection = {
  title: string
  workspace: WorkspaceSummary
  open: boolean
  data: SessionSummary[]
}

/** A session that needs the person, with the workspace it is in. */
export type Attention = {
  session: SessionSummary
  workspace: string
  /** Why: stuck, waiting for an answer, or finished since it was last seen. */
  status: Status
  /** Its workspace's colour. */
  color: string
  /** The other sessions of its workspace, which decide how it is named. */
  peers: SessionSummary[]
}

/** A session found by its name or its workspace's. */
export type Found = FoundSession<SessionSummary>

/** A workspace's sessions of a day, this week or before, as a section of its list. */
export type DayGroup = SessionGroup<SessionSummary> & {
  open: boolean
  /** The ones closing them all would close. */
  closable: SessionSummary[]
  /** In rows of as many as fit. */
  data: SessionSummary[][]
}

/** The session a menu is about. */
export type SessionTarget = {
  id: string
  name: string
  /** How it runs now: what the menu offers to switch it to is the other. */
  mode: SessionMode
  /** Whether it is pinned to the top of its workspace: the menu offers the other. */
  pinned: boolean
}

export type RowProps = {
  session: SessionSummary
  /** Unix seconds, what how long ago it changed is counted from. */
  now: number
  /** The other sessions of its workspace, which decide how it is named. */
  peers: SessionSummary[]
  /** The session that is open beside the list, which is marked. */
  active?: boolean
  /** Not set in under a workspace's name: the workspace's own screen, which is all its. */
  flush?: boolean
  /** A long press asks for what can be done with the session. */
  onMenu: (target: SessionTarget) => void
}

export type CardProps = {
  session: SessionSummary
  now: number
  /** The other sessions of its workspace, which decide how it is named. */
  peers: SessionSummary[]
  /** A long press asks for what can be done with the session. */
  onMenu: (target: SessionTarget) => void
}

export type CardRowProps = {
  sessions: SessionSummary[]
  now: number
  peers: SessionSummary[]
  /** How many cards a full row holds: a short one leaves the rest of it empty. */
  columns: number
  onMenu: (target: SessionTarget) => void
}

export type ListProps = {
  /** The id of the session open beside the list, if one is. */
  active?: string
}

export type PlaceholderProps = {
  online: boolean
}

export type HeadingProps = {
  workspace: WorkspaceSummary
  /** Every workspace's name, which decides the letters on each one's tile. */
  names: string[]
  /** Whether its sessions are shown. */
  open: boolean
  /** Its dots ask for the workspace's menu. */
  onMore: (workspace: string) => void
}

export type TallyProps = {
  sessions: SessionSummary[]
  /** Says nothing when nothing is going on, where the row says enough without "Idle". */
  quiet?: boolean
}

export type WorkspaceRowProps = {
  workspace: WorkspaceSummary
  /** Every workspace's name, which decides the letters on each one's tile. */
  names: string[]
}

export type AttentionProps = {
  items: Attention[]
  now: number
  /** A long press asks for what can be done with the session. */
  onMenu: (target: SessionTarget) => void
}

export type AttentionRowProps = {
  item: Attention
  now: number
  onMenu: (target: SessionTarget) => void
}

export type LabelProps = {
  title: string
}

export type AttentionHeadProps = {
  count: number
  /** Whether any of them is finished, which is what can be cleared. */
  clearable: boolean
  onClear: () => void
}

export type SearchProps = {
  query: string
  onChange: (query: string) => void
}

export type FoundListProps = {
  query: string
  workspaces: WorkspaceSummary[]
  now: number
  onMenu: (target: SessionTarget) => void
}

export type FoundRowProps = {
  found: Found
  peers: SessionSummary[]
  color: string
  now: number
  onMenu: (target: SessionTarget) => void
}

export type DayHeadingProps = {
  group: DayGroup
  onToggle: (group: DayGroup) => void
  onClose: (group: DayGroup) => void
}

export type WorkspaceChipProps = {
  name: string
  color: string
}

export type RunningProps = {
  workspaces: WorkspaceSummary[]
}

export type RunningRowProps = {
  found: Found
  peers: SessionSummary[]
  color: string
  /** Unix seconds, to the second. */
  now: number
  onOpen: (id: string) => void
}

export type NoSessionsProps = {
  workspace: WorkspaceSummary
}

export type ActionsProps = {
  workspace: WorkspaceSummary
}

export type WorkspaceSessionsProps = {
  workspace: WorkspaceSummary
}

export type WorkspaceMenuProps = {
  /** The workspace the menu is about, or `null` while it is closed. */
  workspace: string | null
  onClose: () => void
}

export type NewSessionSheetProps = {
  visible: boolean
  options: AgentOption[]
  onSelect: (key: string) => void
  onClose: () => void
}

/** How many of a workspace's sessions want attention. */
export type Tally = {
  /** Working, waiting on the user, or blocked. */
  running: number
  /** Finished, and not looked at since. */
  review: number
}

export type NewSessionProps = {
  workspace: WorkspaceSummary
}

export type EarlierProps = {
  workspace: string
}

export type UsageProps = {
  workspace: WorkspaceSummary
}

export type MenuProps = {
  /** The session the menu is about, or `null` while it is closed. */
  target: SessionTarget | null
  onClose: () => void
}

/** A new session that was asked for and has not appeared yet. */
export type PendingSession = {
  /** The sessions the workspace had when it was asked for. */
  known: string[]
  /** When it was asked for (Unix milliseconds). */
  at: number
}

export type EmptyProps = {
  online: boolean
  /** Whether the first workspace list has arrived. */
  ready: boolean
}

export type SessionsConfig = {
  /** What a session is up to when it reports no activity of its own, by status. */
  detail: Record<Exclude<Status, 'idle'>, string>
  /** Between what a session is up to and how long ago it changed. */
  separator: string
  /** An idle session is described by how it is shown. */
  modes: Record<SessionSummary['mode'], string>
  /** After their number: a session whose turn is over, with agents it started still running. */
  agents: {
    one: string
    many: string
  }
  tally: {
    /** In place of the counts, when no session wants attention. */
    idle: string
    /** The statuses counted as a session at work: running, waiting on the user, or blocked. */
    running: Status[]
  }
  /** What a tap on a workspace's heading does, for a screen reader. */
  group: {
    open: string
    close: string
    /** The gear on a workspace's screen, for a screen reader. */
    settings: string
    /** The dots on a workspace's heading, for a screen reader, and the menu they open. */
    more: string
  }
  /** After their number: how many sessions a workspace has. */
  count: { none: string; one: string; many: string }
  /** The home's two parts. */
  home: {
    attention: string
    workspaces: string
    /** What a tap on a workspace does, for a screen reader. */
    open: string
  }
  /** What needs the person, at the top of the home. */
  attention: {
    clear: string
    /** What clearing does, for a screen reader. */
    clearHint: string
    /** Once it was cleared, and for how long that is said, in milliseconds. */
    done: string
    doneMs: number
    height: number
  }
  /** Finding a session in every workspace. */
  search: { placeholder: string; none: string; clear: string }
  /** The sessions at work, over every workspace. */
  running: { one: string; many: string; hint: string; title: string; tickMs: number }
  /** A workspace's sessions: the pinned ones, then by day. */
  days: {
    /** The ones that start folded. */
    folded: SessionBucket[]
    closeAll: string
    confirm: {
      title: (count: number) => string
      message: string
      cancel: string
      confirm: (count: number) => string
    }
  }
  /** A workspace's own screen. */
  workspace: {
    sessions: string
    empty: string
    emptyHint: string
    /** The field of dots over it, in points. */
    field: { width: number; height: number }
    /** Opened under a name the computer no longer has: renamed or removed. */
    missing: string
  }
  /** At the top of a workspace's screen, and in its menu: the way to its earlier conversations. */
  earlier: {
    label: string
    /** What it leads to, for a screen reader. */
    hint: string
  }
  /** At the top of a workspace's screen, and in its menu: its agents' plan usage. */
  usage: {
    label: string
    /** What it leads to, for a screen reader. */
    hint: string
  }
  /** At the top of a workspace's screen, and in its menu: its pull requests. */
  reviews: { label: string; hint: string }
  create: {
    label: string
    /** Above the agents to pick from, when the workspace runs more than one. */
    title: string
    /** How a session started from the phone runs: one that takes messages. */
    mode: SessionMode
    /** How long a session just asked for is waited on before the app stops expecting it. */
    waitMs: number
  }
  /** What a long press on a session offers. */
  menu: {
    /** Pinning it to the top of its workspace's list, unpinning it, and what that does. */
    pin: string
    unpin: string
    pinHint: string
    rename: string
    renameHint: string
    /** Switching to the other mode, by the mode it switches to, and what that does. */
    switchTo: Record<SessionMode, string>
    switchHint: string
    /** In the box a new name is typed in, while it is empty. */
    title: string
    save: string
    close: string
    closeHint: string
  }
  empty: {
    online: string
    offline: string
    /** Beside the sessions column, while no session is open. */
    pick: string
  }
  /** What the header's button does, by the view it changes to, for a screen reader. */
  view: Record<SessionsView, string>
}

/** What the person has in front of them when a banner arrives. */
export type BannerView = {
  /** Whether the app is the one on screen. */
  active: boolean
  /** The session open in it, if one is. */
  session?: string
}
