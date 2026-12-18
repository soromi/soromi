import { expect, test } from 'vitest'

import {
  findOpened,
  getAttention,
  getClosable,
  getFinished,
  getOtherView,
  getRowKey,
  getSessionCount,
  getSessionDetail,
  getSessionLine,
  getSessionName,
  getTally,
  isSeen,
  toCardRows,
  toDayGroups,
  toPeaks,
  toSections,
} from './helpers'

//Type
import type { SessionSummary, Status, WorkspaceSummary } from '@soromi/protocol'

const session = (id: string, status: Status = 'idle', title?: string): SessionSummary => ({
  id,
  agent: 'claude',
  account: 'work',
  status,
  mode: 'chat',
  permissionMode: 'default',
  title,
})

const workspace = (name: string, sessions: SessionSummary[] = []): WorkspaceSummary => ({
  name,
  status: 'idle',
  root: `/code/${name}`,
  folders: [],
  accounts: [],
  sessions,
})

test('only the first workspace starts open, until one is opened or folded by hand', () => {
  const workspaces = [workspace('one'), workspace('two'), workspace('three')]

  expect(toSections(workspaces, {}).map((section) => section.open)).toEqual([true, false, false])
  expect(
    toSections(workspaces, { one: true, three: false }).map((section) => section.open),
  ).toEqual([false, false, true])
})

test('a workspace that is folded away keeps its heading and lists no sessions', () => {
  const workspaces = [workspace('one', [session('a')]), workspace('two', [session('b')])]
  const sections = toSections(workspaces, { two: true })

  expect(sections.map((section) => section.open)).toEqual([true, false])
  expect(sections[0].data).toHaveLength(1)
  expect(sections[1].data).toEqual([])
  // What it holds is still known, for its heading's tally.
  expect(sections[1].workspace.sessions).toHaveLength(1)
})

test('a workspace is summed up by its sessions at work and its finished ones', () => {
  const sessions = [
    session('a', 'thinking'),
    session('b', 'waiting-input'),
    session('c', 'blocked'),
    { ...session('d'), updated: 20 },
    session('e', 'idle'),
  ]

  // Finished is a turn that ended since the session was last in view here.
  expect(getTally(sessions, { d: 10 })).toEqual({ running: 3, review: 1 })
  expect(getTally(sessions, { d: 20 })).toEqual({ running: 3, review: 0 })
  expect(getTally([session('e')], {})).toEqual({ running: 0, review: 0 })
})

test('the session that appears after asking for one is the new one, if it comes soon', () => {
  const pending = { known: ['a'], at: 1_000 }
  const sessions = [session('a'), session('b')]

  expect(findOpened(sessions, pending, 2_000)?.id).toBe('b')
  expect(findOpened([session('a')], pending, 2_000)).toBeUndefined()
  // Much later, a new session is someone else's.
  expect(findOpened(sessions, pending, 60_000)).toBeUndefined()
})

test('sessions with no title are told apart by a number after their account', () => {
  const peers = [session('a'), session('b'), session('c', 'idle', 'Search')]

  expect(getSessionName(peers[0], peers)).toBe('work')
  expect(getSessionName(peers[1], peers)).toBe('work 1')
  expect(getSessionName(peers[2], peers)).toBe('Search')
})

test('a banner is not worth showing only for the session that is on screen', () => {
  expect(isSeen('a', { active: true, session: 'a' })).toBe(true)
  // Another session is open, or the list is.
  expect(isSeen('a', { active: true, session: 'b' })).toBe(false)
  expect(isSeen('a', { active: true })).toBe(false)
  // The app is behind another one, with that session still open in it.
  expect(isSeen('a', { active: false, session: 'a' })).toBe(false)
  // A banner about no session in particular.
  expect(isSeen(undefined, { active: true })).toBe(false)
})

test("the grid has a workspace's sessions in rows, the last one as short as it comes", () => {
  const sessions = [session('a'), session('b'), session('c')]
  const rows = toCardRows(sessions, 2)

  expect(rows.map((row) => row.map((one) => one.id))).toEqual([['a', 'b'], ['c']])
  expect(rows.map(getRowKey)).toEqual(['a', 'c'])
  expect(toCardRows([], 2)).toEqual([])
})

test('a workspace says how many sessions it has', () => {
  expect(getSessionCount(0)).toBe('No sessions')
  expect(getSessionCount(1)).toBe('1 session')
  expect(getSessionCount(10)).toBe('10 sessions')
})

test('what needs the person comes from every workspace, the stuck first', () => {
  const web = workspace('web', [
    { ...session('a'), updated: 20 },
    session('b', 'idle'),
    session('c', 'thinking'),
  ])
  const api = workspace('api', [session('d', 'waiting-input'), session('e', 'blocked')])

  const found = getAttention([web, api], { a: 10 })

  expect(found.map((one) => one.session.id)).toEqual(['e', 'd', 'a'])
  expect(found.map((one) => one.workspace)).toEqual(['api', 'api', 'web'])
  expect(found[2].peers).toBe(web.sessions)
  expect(found[2].color).toMatch(/^#/)
  expect(getFinished(found).map((one) => one.id)).toEqual(['a'])
  expect(getAttention([workspace('quiet', [session('f')])], {})).toEqual([])
})

test('the header offers the view that is not showing', () => {
  expect(getOtherView('list')).toBe('grid')
  expect(getOtherView('grid')).toBe('list')
})

test('a session whose turn is over counts as working while its background agents run', () => {
  const agents = [{ name: 'explore', status: 'thinking' as Status, started_at: null }]
  const resting = { ...session('a', 'done'), subagents: agents }

  expect(getSessionDetail(resting, 'done')).toBe('1 agent working in the background')
  expect(getTally([resting], {})).toEqual({ running: 1, review: 0 })
  // While its own turn runs it says what that is doing, as ever.
  expect(getSessionDetail({ ...session('a', 'thinking'), subagents: agents }, 'thinking')).toBe(
    'Working…',
  )
})

test('a workspace says the fullest window of each agent it runs', () => {
  const usage = (account: string, agent: string, ...percents: number[]) => ({
    account,
    agent,
    signedIn: true,
    usage: { agent, windows: percents.map((percent) => ({ label: '5h', percent })) },
  })
  const logins = [
    { account: 'work', agent: 'claude' },
    { account: 'home', agent: 'claude' },
    { account: 'work', agent: 'codex' },
  ]
  const read = [
    usage('work', 'claude', 9, 41.6),
    usage('home', 'claude', 12),
    usage('other', 'claude', 99),
    usage('work', 'codex'),
  ]

  expect(toPeaks(read, logins)).toEqual([{ agent: 'claude', percent: 42 }])
})

test('sessions are grouped by day, the older ones folded until they are opened', () => {
  const now = Math.floor(new Date(2026, 10, 20, 12).getTime() / 1000)
  const day = 86_400
  const sessions = [
    { ...session('old'), updated: now - 30 * day },
    { ...session('today'), updated: now - 60 },
    { ...session('queued'), updated: now - 30 * day, queued: [{ id: 'q', text: 'x', files: [] }] },
    { ...session('week'), updated: now - 2 * day },
  ] as SessionSummary[]
  const seen = Object.fromEntries(sessions.map((one) => [one.id, now]))

  const groups = toDayGroups(sessions, seen, now, 1, {})
  expect(groups.map((group) => [group.id, group.open, group.data.length])).toEqual([
    ['today', true, 1],
    ['week', true, 1],
    ['older', false, 0],
  ])
  // Nothing of today's is offered to be closed, nor what has messages waiting to go.
  expect(groups.map((group) => group.closable.map((one) => one.id))).toEqual([
    [],
    ['week'],
    ['old'],
  ])
  expect(toDayGroups(sessions, seen, now, 2, { older: false })[2].data).toHaveLength(1)
  expect(getClosable([session('b', 'blocked')], {})).toEqual([])
})

test('pinned sessions come first, open, and are not offered to be closed all at once', () => {
  const now = Math.floor(new Date(2026, 10, 20, 12).getTime() / 1000)
  const sessions = [
    { ...session('today'), updated: now - 60 },
    { ...session('kept'), updated: now - 90 * 86_400, pinned: now - 10 },
  ] as SessionSummary[]

  const groups = toDayGroups(sessions, {}, now, 1, {})
  expect(groups.map((group) => [group.id, group.label, group.open, group.closable])).toEqual([
    ['pinned', 'Pinned', true, []],
    ['today', 'Today', true, []],
  ])
})

test('a session says how long ago it changed, unless it is at work now', () => {
  const now = 1_700_010_000
  expect(getSessionLine({ ...session('a', 'done'), updated: now - 2 * 3600 }, 'done', now)).toBe(
    'Finished · 2h ago',
  )
  expect(getSessionLine({ ...session('a', 'thinking'), updated: now - 60 }, 'thinking', now)).toBe(
    'Working…',
  )
  // Not changed since the computer started: no time to say.
  expect(getSessionLine(session('a', 'done'), 'done', now)).toBe('Finished')
})
