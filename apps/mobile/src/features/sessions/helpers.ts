import {
  conversationAge,
  groupSessions,
  needsYou,
  runningAgents,
  sameLogin,
  sessionLabel,
  sessionStatus,
  usagePeak,
  viewedStatus,
  workspaceColor,
} from '@soromi/core'

//Config
import { routes } from '@/config/router'

//Constants
import { SESSIONS } from './constants/sessions'

//Type
import type { Login, SeenSessions, SessionBucket } from '@soromi/core'
import type { LoginUsage, SessionSummary, Status, WorkspaceSummary } from '@soromi/protocol'
import type { Href } from 'expo-router'
import type { SessionsView } from '@/states/preferences/preferences.state.type'
import type {
  Attention,
  BannerView,
  DayGroup,
  Found,
  PendingSession,
  SessionSection,
  Tally,
} from './types'

/** A session's name as the desktop shows it: its own title, what its conversation is about, or
 * the account it runs under. */
export const getSessionName = (session: SessionSummary, peers: SessionSummary[]): string =>
  sessionLabel(session, peers)

/**
 * What a session is up to, in a line: what it reports doing, the agents it left running in the
 * background once its own turn is over, or what its status says. `status` is the one the list
 * shows, where finished means not seen here yet.
 */
export const getSessionDetail = (session: SessionSummary, status: Status): string => {
  if (session.activity) return session.activity
  const background = runningAgents(session)
  if (background > 0 && sessionStatus(session) !== session.status) {
    return `${background} ${background === 1 ? SESSIONS.agents.one : SESSIONS.agents.many}`
  }
  if (status === 'idle') return SESSIONS.modes[session.mode]

  return SESSIONS.detail[status]
}

/**
 * A session's line under its name: what it is up to, and how long ago it last changed ("Finished
 * · 2h ago"). One at work says only what it is doing, which is now. `now` is Unix seconds.
 */
export const getSessionLine = (session: SessionSummary, status: Status, now: number): string => {
  const detail = getSessionDetail(session, status)
  if (session.updated === undefined || status === 'thinking') return detail

  return `${detail}${SESSIONS.separator}${conversationAge(session.updated, now)}`
}

export const getSessionKey = (session: SessionSummary): string => session.id

/** Where a workspace's sessions are, with what can be done there. */
export const getWorkspaceHref = (workspace: string): Href => ({
  pathname: routes.app.workspace,
  params: { name: workspace },
})

export const getWorkspaceKey = (workspace: WorkspaceSummary): string => workspace.name

/** How many sessions a workspace has, in words: "No sessions", "1 session", "10 sessions". */
export const getSessionCount = (count: number): string =>
  count === 0
    ? SESSIONS.count.none
    : `${count} ${count === 1 ? SESSIONS.count.one : SESSIONS.count.many}`

/**
 * The sessions that need the person, across every workspace: stuck first, then waiting for an
 * answer, then finished and not seen here since, each the latest first.
 */
export const getAttention = (workspaces: WorkspaceSummary[], seen: SeenSessions): Attention[] =>
  needsYou(workspaces, seen).map((item) => ({
    ...item,
    color: getWorkspaceColor(workspaces, item.workspace),
    peers: workspaces.find((workspace) => workspace.name === item.workspace)?.sessions ?? [],
  }))

/** A workspace's colour: the one chosen for it, or the one its name comes to. */
export const getWorkspaceColor = (workspaces: WorkspaceSummary[], name: string): string =>
  workspaceColor(name, workspaces.find((workspace) => workspace.name === name)?.color)

/** The finished ones of what needs the person: those that are cleared by counting them as seen. */
export const getFinished = (items: Attention[]): SessionSummary[] =>
  items.filter((item) => item.status === 'done').map((item) => item.session)

export const getAttentionKey = (item: Attention): string => item.session.id

/** Where a workspace's own settings are. */
export const getWorkspaceSettingsHref = (workspace: string): Href => ({
  pathname: routes.app.workspaceSettings,
  params: { name: workspace },
})

/** Where a workspace's earlier conversations are, to carry one on. */
export const getConversationsHref = (workspace: string): Href => ({
  pathname: routes.app.conversations,
  params: { name: workspace },
})

/** Where a workspace's plan usage is shown in full. */
export const getUsageHref = (workspace: string): Href => ({
  pathname: routes.app.usage,
  params: { name: workspace },
})

/** Where a workspace's pull requests are. */
export const getReviewsHref = (workspace: string): Href => ({
  pathname: routes.app.reviews,
  params: { name: workspace },
})

/** Where a session's conversation lives. */
export const getSessionHref = (id: string): Href => ({
  pathname: routes.app.session,
  params: { id },
})

/**
 * Every workspace as a list section. One that is folded away keeps its heading and lists no
 * sessions. Until one is opened or folded by hand, only the first is open, so a long list starts
 * short.
 */
export const toSections = (
  workspaces: WorkspaceSummary[],
  collapsed: Record<string, boolean>,
): SessionSection[] =>
  workspaces.map((workspace, index) => {
    const open = !(collapsed[workspace.name] ?? index > 0)

    return { title: workspace.name, workspace, open, data: open ? workspace.sessions : [] }
  })

/** A workspace's sessions in rows of `columns` cards, for the grid; the last as short as it comes. */
export const toCardRows = (sessions: SessionSummary[], columns: number): SessionSummary[][] => {
  const rows: SessionSummary[][] = []
  for (let start = 0; start < sessions.length; start += columns) {
    rows.push(sessions.slice(start, start + columns))
  }

  return rows
}

/** A row of cards is known by the first session in it. */
export const getRowKey = (row: SessionSummary[]): string => row[0]?.id ?? ''

/** The view the header's button changes to: the one that is not showing. */
export const getOtherView = (view: SessionsView): SessionsView =>
  view === 'list' ? 'grid' : 'list'

/** How many of a workspace's sessions are at work or stuck, and how many have finished. */
export const getTally = (sessions: SessionSummary[], seen: SeenSessions): Tally => {
  const statuses = sessions.map((session) => viewedStatus(session, seen[session.id]))

  return {
    running: statuses.filter((status) => SESSIONS.tally.running.includes(status)).length,
    review: statuses.filter((status) => status === 'done').length,
  }
}

/** Whether something in a workspace is at work. */
export const isRunning = (workspace: WorkspaceSummary): boolean =>
  workspace.sessions.some((session) => sessionStatus(session) === 'thinking')

/**
 * A workspace's sessions, the pinned ones first and then by when they were last at work, each
 * group in rows of `columns`. A group
 * that is folded keeps its heading and lists none. `folded` has what was folded or opened by hand:
 * until then, only the older ones are.
 */
export const toDayGroups = (
  sessions: SessionSummary[],
  seen: SeenSessions,
  now: number,
  columns: number,
  folded: Partial<Record<SessionBucket, boolean>>,
): DayGroup[] =>
  groupSessions(sessions, now, (session) => viewedStatus(session, seen[session.id])).map(
    (group) => {
      const open = !(folded[group.id] ?? SESSIONS.days.folded.includes(group.id))

      return {
        ...group,
        open,
        // Today's are what is being worked on, and pinned ones are kept on purpose: closing them
        // all is not offered.
        closable:
          group.id === 'today' || group.id === 'pinned' ? [] : getClosable(group.sessions, seen),
        data: open ? toCardRows(group.sessions, columns) : [],
      }
    },
  )

/** The sessions of a group that closing them all would close: idle, with nothing queued. */
export const getClosable = (sessions: SessionSummary[], seen: SeenSessions): SessionSummary[] =>
  sessions.filter(
    (session) =>
      viewedStatus(session, seen[session.id]) === 'idle' && !(session.queued?.length ?? 0),
  )

/** Each agent's fullest window among a workspace's logins, for the agents that tell any. */
export const toPeaks = (
  usage: LoginUsage[],
  logins: Login[],
): { agent: string; percent: number }[] => {
  const peaks = new Map<string, number>()
  for (const one of usage) {
    const percent = usagePeak(one.usage)
    if (percent === null || !logins.some((login) => sameLogin(login, one))) continue
    peaks.set(one.agent, Math.max(percent, peaks.get(one.agent) ?? 0))
  }

  return [...peaks].map(([agent, percent]) => ({ agent, percent }))
}

export const getFoundKey = (found: Found): string => found.session.id

/**
 * The session that appeared in a workspace since a new one was asked for, if that was recent
 * enough to be the one: a session the desktop opens much later is not ours to jump into.
 */
export const findOpened = (
  sessions: SessionSummary[],
  pending: PendingSession,
  now: number,
): SessionSummary | undefined => {
  if (now - pending.at > SESSIONS.create.waitMs) return undefined

  return sessions.find((session) => !pending.known.includes(session.id))
}

/**
 * Whether the person is already looking at what a banner is about: the app is on screen with that
 * session open. Anywhere else (another session, the list, another app) the banner says something
 * they cannot see.
 */
export const isSeen = (session: string | undefined, view: BannerView): boolean =>
  view.active && session !== undefined && session === view.session
