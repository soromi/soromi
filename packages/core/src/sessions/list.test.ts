import type { Status, SubAgent } from '@soromi/protocol'
import { expect, test } from 'vitest'

import {
  arrangeSessions,
  groupSessions,
  needsYou,
  runningFor,
  runningSessions,
  searchSessions,
  sessionAge,
  sessionLabel,
  viewedStatus,
  workspaceInitials,
} from './list'

const now = Date.UTC(2026, 9, 19, 12) / 1000

const session = (id: string, status: Status, updated?: number, subagents?: SubAgent[]) => ({
  id,
  status,
  updated,
  subagents,
})
const ids = (list: { id: string }[]) => list.map((s) => s.id)

test('what wants the person comes first, then what works, what finished, and idle ones last', () => {
  const { sorted } = arrangeSessions([
    session('idle', 'idle', now - 10),
    session('done', 'done', now - 50),
    session('running', 'thinking', now - 40),
    session('blocked', 'blocked', now - 30),
    session('waiting', 'waiting-input', now - 20),
  ])

  expect(ids(sorted)).toEqual(['waiting', 'blocked', 'running', 'done', 'idle'])
})

test('idle ones go most recently at work first, those never at work last, in their own order', () => {
  const { sorted } = arrangeSessions([
    session('a', 'idle'),
    session('b', 'idle', now - 3600),
    session('c', 'idle'),
    session('d', 'idle', now - 60),
  ])

  expect(ids(sorted)).toEqual(['d', 'b', 'a', 'c'])
})

test('a session whose agents still run in the background sits with the working ones', () => {
  const agent: SubAgent = { name: 'explore', status: 'thinking', started_at: null }
  const { sorted } = arrangeSessions([
    session('idle', 'idle', now),
    session('background', 'idle', now - 600, [agent]),
  ])

  expect(ids(sorted)).toEqual(['background', 'idle'])
})

test('idle ones past the few most recent fold away, but never the one in view', () => {
  const sessions = [
    session('running', 'thinking', now - 900),
    ...[1, 2, 3, 4, 5, 6].map((n) => session(`idle${n}`, 'idle', now - n * 60)),
  ]

  expect(ids(arrangeSessions(sessions).shown)).toEqual(['running', 'idle1', 'idle2', 'idle3'])
  expect(ids(arrangeSessions(sessions, 'idle5').shown)).toEqual([
    'running',
    'idle1',
    'idle2',
    'idle3',
    'idle5',
  ])
  // The one in view among the recent ones takes one of their places.
  expect(ids(arrangeSessions(sessions, 'idle2').shown)).toEqual([
    'running',
    'idle1',
    'idle2',
    'idle3',
  ])
})

test('nothing folds when only one would', () => {
  const sessions = [1, 2, 3, 4].map((n) => session(`idle${n}`, 'idle', now - n * 60))

  expect(ids(arrangeSessions(sessions).shown)).toEqual(['idle1', 'idle2', 'idle3', 'idle4'])
})

test('working sessions never fold, however many there are', () => {
  const sessions = [1, 2, 3, 4, 5].map((n) => session(`done${n}`, 'done', now - n * 60))

  expect(arrangeSessions(sessions).shown).toHaveLength(5)
})

test('a session says how long ago it was last at work, in a few characters', () => {
  expect(sessionAge(now - 20, now)).toBe('now')
  expect(sessionAge(now - 5 * 60, now)).toBe('5m')
  expect(sessionAge(now - 3 * 3600, now)).toBe('3h')
  expect(sessionAge(now - 2 * 86_400, now)).toBe('2d')
  expect(sessionAge(now - 15 * 86_400, now)).toBe('2w')
  expect(sessionAge(now - 95 * 86_400, now)).toBe('3mo')
  // A clock a little behind the computer's does not say "in the future".
  expect(sessionAge(now + 30, now)).toBe('now')
})

test('a session goes by its own name, else its topic, else its account numbered', () => {
  const named = { id: 's1', account: 'bookr', title: 'Auth', topic: 'Fix the login' }
  const topical = { id: 's2', account: 'bookr', topic: 'Customer tags' }
  const plain = { id: 's3', account: 'bookr' }
  const another = { id: 's4', account: 'bookr' }
  const all = [named, topical, plain, another]

  expect(sessionLabel(named, all)).toBe('Auth')
  expect(sessionLabel(topical, all)).toBe('Customer tags')
  // Only the ones that go by the account are numbered among themselves.
  expect(sessionLabel(plain, all)).toBe('bookr')
  expect(sessionLabel(another, all)).toBe('bookr 1')
})

test('a turn that ended since the session was last seen reads as finished, until it is seen', () => {
  const finished = session('s1', 'idle', now)

  expect(viewedStatus(finished, now - 60)).toBe('done')
  expect(viewedStatus(finished, now + 5)).toBe('idle')
  // Never seen by this viewer: what it did before is not news.
  expect(viewedStatus(finished, undefined)).toBe('idle')
  // A terminal's finished turn, once seen, is idle like any other.
  expect(viewedStatus(session('s2', 'done', now - 600), now)).toBe('idle')
  // Work and requests read as they are, seen or not.
  expect(viewedStatus(session('s3', 'waiting-input', now), now + 5)).toBe('waiting-input')
  expect(viewedStatus(session('s4', 'thinking', now), now - 60)).toBe('thinking')
})

test('what needs the person: stuck, then waiting, then finished unseen; never the one in view', () => {
  const workspaces = [
    {
      name: 'bookr',
      sessions: [
        session('finished', 'idle', now - 30),
        session('seen', 'idle', now - 600),
        session('running', 'thinking', now),
        session('in-view', 'waiting-input', now),
      ],
    },
    {
      name: 'nofomo',
      sessions: [
        session('waiting', 'waiting-input', now - 100),
        session('blocked', 'blocked', now - 900),
      ],
    },
  ]
  const seen = { finished: now - 60, seen: now - 300, running: now - 60, waiting: now - 900 }
  const items = needsYou(workspaces, seen, 'in-view')

  expect(items.map((item) => [item.workspace, item.session.id, item.status])).toEqual([
    ['nofomo', 'blocked', 'blocked'],
    ['nofomo', 'waiting', 'waiting-input'],
    ['bookr', 'finished', 'done'],
  ])
})

test("a list can go by the viewer's status: a finished, unseen chat sits above the idle ones", () => {
  const sessions = [session('older', 'idle', now - 60), session('unseen', 'idle', now - 600)]
  const seen: Record<string, number> = { older: now, unseen: now - 900 }
  const { sorted } = arrangeSessions(sessions, undefined, undefined, (s) =>
    viewedStatus(s, seen[s.id]),
  )

  expect(ids(sorted)).toEqual(['unseen', 'older'])
})

// Two hours into a local day, so "an hour ago" is today and "three hours ago" is yesterday
// wherever the tests run.
const twoAm = new Date(2026, 9, 19, 2).getTime() / 1000
const HOUR = 3600
const DAY = 86_400

test('sessions group by the local day they were last at work, the active ones with today', () => {
  const groups = groupSessions(
    [
      session('old', 'idle', twoAm - 9 * DAY),
      session('yesterday', 'idle', twoAm - 3 * HOUR),
      session('recent', 'idle', twoAm - HOUR),
      session('last-week', 'idle', twoAm - 6 * DAY),
      session('running-ages-ago', 'thinking', twoAm - 30 * DAY),
      session('never', 'idle'),
    ],
    twoAm,
  )

  expect(groups.map((g) => [g.id, g.label, ids(g.sessions)])).toEqual([
    ['today', 'Today', ['running-ages-ago', 'recent']],
    ['week', 'This week', ['yesterday', 'last-week']],
    ['older', 'Older', ['old', 'never']],
  ])
})

test('pinned sessions come first, in the order they were pinned, whatever they are doing', () => {
  const pin = (id: string, status: Status, updated: number, pinned: number) => ({
    ...session(id, status, updated),
    pinned,
  })
  const groups = groupSessions(
    [
      session('recent', 'idle', twoAm - HOUR),
      pin('second', 'idle', twoAm - 9 * DAY, 200),
      pin('first', 'idle', twoAm - 30 * DAY, 100),
      pin('busy', 'blocked', twoAm - HOUR, 300),
    ],
    twoAm,
  )

  expect(groups.map((g) => [g.id, g.label, ids(g.sessions)])).toEqual([
    ['pinned', 'Pinned', ['first', 'second', 'busy']],
    ['today', 'Today', ['recent']],
  ])
})

test('empty groups are left out', () => {
  const groups = groupSessions([session('a', 'idle', twoAm - HOUR)], twoAm)

  expect(groups.map((g) => g.id)).toEqual(['today'])
  expect(groupSessions([], twoAm)).toEqual([])
})

test('a search finds sessions by name in every workspace, or a whole workspace by its name', () => {
  const named = (id: string, title: string, updated: number) => ({
    id,
    title,
    topic: undefined,
    account: 'personal',
    status: 'idle' as Status,
    updated,
    subagents: undefined,
  })
  const workspaces = [
    { name: 'Bookr', sessions: [named('b1', 'Google Reviews', 10), named('b2', 'Playwright', 20)] },
    { name: 'Nofomo', sessions: [named('n1', 'Review queue', 5)] },
  ]

  expect(searchSessions(workspaces, 'review').map((f) => [f.workspace, f.session.id])).toEqual([
    ['Bookr', 'b1'],
    ['Nofomo', 'n1'],
  ])
  // Most recently at work first within a workspace.
  expect(searchSessions(workspaces, 'bookr').map((f) => f.session.id)).toEqual(['b2', 'b1'])
  expect(searchSessions(workspaces, '  ')).toEqual([])
  expect(searchSessions(workspaces, 'zzz')).toEqual([])
})

test('a tile shows two initials for two words, and a second letter when one-word names clash', () => {
  const names = [
    'Bookr',
    'Solymar Platform',
    'soromi',
    'Kura',
    'Kazomi IoT',
    'Kazomi',
    'kioku-notes',
  ]

  expect(names.map((name) => workspaceInitials(name, names))).toEqual([
    'B',
    'SP',
    'S',
    'Ku',
    'KI',
    'Ka',
    'KN',
  ])
  expect(workspaceInitials('', names)).toBe('?')
  expect(workspaceInitials('K', ['K', 'Kura'])).toBe('K')
})

test('the sessions at work are listed across workspaces, the one at it longest first', () => {
  const found = runningSessions([
    {
      name: 'a',
      sessions: [session('a-idle', 'idle', now), session('a-run', 'thinking', now - 60)],
    },
    {
      name: 'b',
      sessions: [session('b-run', 'thinking', now - 600), session('b-new', 'thinking')],
    },
  ])

  expect(found.map((f) => [f.workspace, f.session.id])).toEqual([
    ['b', 'b-run'],
    ['a', 'a-run'],
    ['b', 'b-new'],
  ])
  expect(runningSessions([{ name: 'a', sessions: [session('x', 'done', now)] }])).toEqual([])
})

test('a running time reads to the second under an hour, to the minute past it', () => {
  expect(runningFor(now - 45, now)).toBe('45s')
  expect(runningFor(now - 185, now)).toBe('3m 05s')
  expect(runningFor(now - 760, now)).toBe('12m 40s')
  expect(runningFor(now - 3720, now)).toBe('1h 02m')
  expect(runningFor(now + 5, now)).toBe('0s')
})
