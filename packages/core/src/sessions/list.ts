//Types
import type { SessionSummary, Status } from '@soromi/protocol'

import { sessionStatus } from './status'

/** How many idle sessions a workspace's list keeps in view before folding the rest away. */
export const RECENT_IDLE = 3

type Listed = Pick<SessionSummary, 'id' | 'status' | 'subagents' | 'updated' | 'pinned'>
type Named = Pick<SessionSummary, 'id' | 'title' | 'topic' | 'account'>

const IDLE = 3

/**
 * A session's name: the one it was given, else what its conversation is about, else the account
 * it runs under, numbered when others of the workspace go by the same account ("bookr 1").
 */
export function sessionLabel(session: Named, sessions: Named[]): string {
  if (session.title) return session.title
  if (session.topic) return session.topic
  const peers = sessions.filter((s) => !s.title && !s.topic && s.account === session.account)
  const index = peers.findIndex((s) => s.id === session.id)

  return index <= 0 ? session.account : `${session.account} ${index}`
}

/**
 * When one viewer last had each session in view, by id, in Unix seconds. A session it has never
 * seen is not in it: what such a one did before is not news to it.
 */
export type SeenSessions = Record<string, number>

/**
 * A session's status as one viewer's list shows it. A turn that ended since the viewer last had
 * the session in view reads as finished ('done'), a chat's as much as a terminal's; once seen, it
 * is idle again. `seen` is when the viewer last had it in view (`undefined`: never, so nothing in
 * it is news).
 */
export function viewedStatus(session: Listed, seen: number | undefined): Status {
  const status = sessionStatus(session)
  if (status !== 'idle' && status !== 'done') return status

  return seen !== undefined && session.updated !== undefined && session.updated > seen
    ? 'done'
    : 'idle'
}

/** A session that wants the person, and the workspace it is in. */
export interface NeedsYou<T> {
  workspace: string
  session: T
  /** Why: 'blocked', 'waiting-input', or 'done' (finished since it was last seen). */
  status: Status
}

const NEEDS_YOU: Status[] = ['blocked', 'waiting-input', 'done']

/**
 * The sessions that want the person, across every workspace, but for `current` (the one in view):
 * stuck first, then waiting for an answer, then finished since last seen; each most recent first.
 */
export function needsYou<T extends Listed>(
  workspaces: { name: string; sessions: T[] }[],
  seen: SeenSessions,
  current?: string,
): NeedsYou<T>[] {
  const found = workspaces.flatMap((workspace) =>
    workspace.sessions
      .filter((session) => session.id !== current)
      .map((session) => ({
        workspace: workspace.name,
        session,
        status: viewedStatus(session, seen[session.id]),
      }))
      .filter((item) => NEEDS_YOU.includes(item.status)),
  )

  return found.sort(
    (a, b) =>
      NEEDS_YOU.indexOf(a.status) - NEEDS_YOU.indexOf(b.status) ||
      (b.session.updated ?? 0) - (a.session.updated ?? 0),
  )
}

/** Where a session sits in a list: what wants the person, what is working, what finished, idle. */
function rank(status: Status): number {
  switch (status) {
    case 'waiting-input':
    case 'blocked':
      return 0
    case 'thinking':
      return 1
    case 'done':
      return 2
    default:
      return IDLE
  }
}

/** Sessions in list order: by rank, then most recently at work first, then as they came. */
function ranked<T extends Listed>(
  sessions: T[],
  statusOf: (session: T) => Status,
): { session: T; index: number; rank: number }[] {
  return sessions
    .map((session, index) => ({ session, index, rank: rank(statusOf(session)) }))
    .sort(
      (a, b) =>
        a.rank - b.rank || (b.session.updated ?? 0) - (a.session.updated ?? 0) || a.index - b.index,
    )
}

/**
 * A workspace's sessions as its list shows them. `sorted` is all of them: what wants the person
 * first, then what is working, what finished, and the idle ones last, each group most recently at
 * work first. `shown` is the same with the idle ones past the `keep` most recent folded away, all
 * but `current` (the one in view), and none folded when only one would be: a click to see "1 more"
 * costs more than the line it saves. `statusOf` is the status the list goes by (a viewer's own,
 * where finished means not yet seen); by default the session's.
 */
export function arrangeSessions<T extends Listed>(
  sessions: T[],
  current?: string,
  keep = RECENT_IDLE,
  statusOf: (session: T) => Status = sessionStatus,
): { sorted: T[]; shown: T[] } {
  const sorted = ranked(sessions, statusOf)
  let idle = 0
  const shown = sorted.filter(({ session, rank }) => {
    if (rank < IDLE) return true
    if (idle < keep) {
      idle += 1
      return true
    }
    return session.id === current
  })
  const all = sorted.map(({ session }) => session)

  return {
    sorted: all,
    shown: sorted.length - shown.length < 2 ? all : shown.map(({ session }) => session),
  }
}

/**
 * How long ago a session was last at work, short enough for a list row: "now", "5m", "3h", "2d",
 * "3w", then months ("4mo"). `updated` and `now` are Unix seconds.
 */
export function sessionAge(updated: number, now: number): string {
  const seconds = Math.max(0, now - updated)
  if (seconds < 60) return 'now'
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)}h`
  const days = Math.floor(seconds / 86_400)
  if (days < 7) return `${days}d`
  if (days < 30) return `${Math.floor(days / 7)}w`

  return `${Math.floor(days / 30)}mo`
}

/** Where a workspace's list puts a session: pinned, or by when it was last at work. */
export type SessionBucket = 'pinned' | 'today' | 'week' | 'older'

export interface SessionGroup<T> {
  id: SessionBucket
  label: string
  sessions: T[]
}

const BUCKETS: { id: SessionBucket; label: string }[] = [
  { id: 'pinned', label: 'Pinned' },
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'This week' },
  { id: 'older', label: 'Older' },
]

/** The start of the local day `now` (Unix seconds) falls in, in Unix seconds. */
export function localDayStart(now: number): number {
  const day = new Date(now * 1000)
  day.setHours(0, 0, 0, 0)

  return Math.floor(day.getTime() / 1000)
}

/**
 * A workspace's sessions as its list shows them: the pinned ones first, in the order they were
 * pinned, so they stay where the person put them; then the rest by when they were last at work:
 * today (since midnight, local time), this week (the seven days before that), and older, without
 * the empty groups. A session that is not idle is today's whatever its time. Within a day, what
 * wants the person comes first, then what is working, what finished, and the idle ones most
 * recently at work first. `statusOf` is the status the list goes by (see `arrangeSessions`).
 */
export function groupSessions<T extends Listed>(
  sessions: T[],
  now: number,
  statusOf: (session: T) => Status = sessionStatus,
): SessionGroup<T>[] {
  const dayStart = localDayStart(now)
  const weekStart = dayStart - 7 * 86_400
  const bucketOf = (session: T, rank: number): SessionBucket => {
    if (session.pinned != null) return 'pinned'
    if (rank < IDLE) return 'today'
    const at = session.updated ?? 0
    if (at >= dayStart) return 'today'
    if (at >= weekStart) return 'week'

    return 'older'
  }
  const ordered = ranked(sessions, statusOf)
  const pinned = sessions
    .filter((session) => session.pinned != null)
    .sort((a, b) => (a.pinned ?? 0) - (b.pinned ?? 0))

  return BUCKETS.map(({ id, label }) => ({
    id,
    label,
    sessions:
      id === 'pinned'
        ? pinned
        : ordered.filter((one) => bucketOf(one.session, one.rank) === id).map((one) => one.session),
  })).filter((group) => group.sessions.length > 0)
}

/** A session found by name, and the workspace it is in. */
export interface FoundSession<T> {
  workspace: string
  session: T
}

/**
 * The sessions whose name holds `query`, across every workspace in order, or every session of a
 * workspace whose own name holds it; within a workspace in list order. Nothing for a blank query.
 */
export function searchSessions<T extends Listed & Named>(
  workspaces: { name: string; sessions: T[] }[],
  query: string,
  statusOf: (session: T) => Status = sessionStatus,
): FoundSession<T>[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return []

  return workspaces.flatMap((workspace) => {
    const whole = workspace.name.toLowerCase().includes(needle)

    return ranked(workspace.sessions, statusOf)
      .map((one) => one.session)
      .filter(
        (session) =>
          whole || sessionLabel(session, workspace.sessions).toLowerCase().includes(needle),
      )
      .map((session) => ({ workspace: workspace.name, session }))
  })
}

/**
 * The letters on a workspace's tile: the initials of its first two words ("Solymar Platform" is
 * SP), or a one-word name's first letter, its first two ("Ku", "Ka") when another one-word
 * workspace among `names` starts with the same letter.
 */
export function workspaceInitials(name: string, names: string[]): string {
  const words = name.split(/[\s_-]+/).filter(Boolean)
  if (words.length === 0) return '?'
  if (words.length > 1) return (words[0][0] + words[1][0]).toUpperCase()
  const first = words[0][0].toUpperCase()
  const clash = names.some((other) => {
    if (other === name) return false
    const theirs = other.split(/[\s_-]+/).filter(Boolean)

    return theirs.length === 1 && theirs[0][0].toUpperCase() === first
  })

  return clash && words[0].length > 1 ? first + words[0][1].toLowerCase() : first
}

/**
 * The sessions at work across every workspace, the one at it longest first (a session's `updated`
 * is when its turn began). `statusOf` as for `arrangeSessions`.
 */
export function runningSessions<T extends Listed>(
  workspaces: { name: string; sessions: T[] }[],
  statusOf: (session: T) => Status = sessionStatus,
): FoundSession<T>[] {
  return workspaces
    .flatMap((workspace) =>
      workspace.sessions
        .filter((session) => statusOf(session) === 'thinking')
        .map((session) => ({ workspace: workspace.name, session })),
    )
    .sort((a, b) => (a.session.updated ?? Infinity) - (b.session.updated ?? Infinity))
}

/**
 * How long a session has been at work, to the second, for a list that ticks: "45s", "3m 05s",
 * "1h 02m". `since` and `now` are Unix seconds.
 */
export function runningFor(since: number, now: number): string {
  const seconds = Math.max(0, now - since)
  if (seconds < 60) return `${seconds}s`
  const pad = (n: number) => String(n).padStart(2, '0')
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${pad(seconds % 60)}s`

  return `${Math.floor(seconds / 3600)}h ${pad(Math.floor((seconds % 3600) / 60))}m`
}
