import { expect, it } from 'vitest'

import {
  accountNameTaken,
  accountViews,
  joinNames,
  loginFolder,
  withoutLogin,
  workspacesUsing,
} from './accounts'

import type { AccountProfile } from '@soromi/protocol'

const profiles: AccountProfile[] = [
  { name: 'work', providers: { codex: { configDir: '~/.c' }, claude: { configDir: '~/.w' } } },
  { name: 'empty', providers: {} },
]

it('lists the computer user’s own logins first, only those signed in to', () => {
  const views = accountViews(profiles, { 'claude::': true, 'grok::': false, 'claude::~/.w': false })
  expect(views.map((view) => [view.name, view.own])).toEqual([
    ['personal', true],
    ['work', false],
    ['empty', false],
  ])
  expect(views[0]?.logins.map((login) => login.agent)).toEqual(['claude'])
  expect(views[0]?.logins.map(loginFolder)).toEqual(['~/.claude'])
  // In the order agents are offered, and not known is not the same as signed out.
  expect(views[1]?.logins).toEqual([
    { agent: 'claude', configDir: '~/.w', signedIn: false },
    { agent: 'codex', configDir: '~/.c', signedIn: undefined },
  ])
  expect(views[2]?.logins).toEqual([])
})

it('takes a login out, and tells a name taken in any case', () => {
  const [work] = profiles as [AccountProfile]
  expect(withoutLogin(work, 'codex').providers).toEqual({ claude: { configDir: '~/.w' } })
  expect(accountNameTaken(' Work ', profiles)).toBe(true)
  expect(accountNameTaken('other', profiles)).toBe(false)
})

it('says which workspaces use an account', () => {
  const workspaces = [
    { name: 'a', accounts: [{ id: 'work', agent: 'claude' }], sessions: [] },
    { name: 'b', accounts: [], sessions: [{ account: 'work', agent: 'codex' }] },
    { name: 'c', accounts: [{ id: 'personal', agent: 'claude' }], sessions: [] },
  ] as unknown as Parameters<typeof workspacesUsing>[0]
  expect(workspacesUsing(workspaces, 'work')).toEqual(['a', 'b'])
  expect(workspacesUsing(workspaces, 'work', 'codex')).toEqual(['b'])
})

it('joins names as a sentence does', () => {
  expect(joinNames([])).toBe('')
  expect(joinNames(['a'])).toBe('a')
  expect(joinNames(['a', 'b'])).toBe('a and b')
  expect(joinNames(['a', 'b', 'c'])).toBe('a, b and c')
  expect(joinNames(['a', 'b', 'c', 'd'])).toBe('a, b and 2 more')
})
