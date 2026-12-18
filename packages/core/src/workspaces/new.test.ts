import { expect, test } from 'vitest'

import {
  freeColor,
  isSignedIn,
  loginsToCheck,
  newAgentAccounts,
  newAgentRows,
  newWorkspaceLacks,
  withNewAgent,
} from './new'

import { WORKSPACE_COLORS } from './color'

const profiles = [{ name: 'work', providers: { claude: { configDir: '/w/claude' } } }] as never

test('the first agent that can run is on until one is set', () => {
  const rows = newAgentRows(profiles, { 'claude::': false, 'codex::': true, 'grok::': false }, {})

  expect(rows.map((row) => [row.agent, row.account, row.on])).toEqual([
    ['claude', 'work', true],
    ['codex', 'personal', false],
    ['grok', undefined, false],
  ])
  expect(newAgentAccounts(rows)).toEqual([{ agent: 'claude', id: 'work' }])
})

test('turning another on leaves the first on', () => {
  const rows = newAgentRows(profiles, {}, {})
  const set = withNewAgent(rows, {}, 'codex', { on: true })
  const next = newAgentRows(profiles, {}, set)

  expect(newAgentAccounts(next).map((one) => one.agent)).toEqual(['claude', 'codex'])
  const off = withNewAgent(next, set, 'claude', { on: false })
  expect(newAgentAccounts(newAgentRows(profiles, {}, off)).map((one) => one.agent)).toEqual([
    'codex',
  ])
})

test('an account that stops being offered gives way to the first that is', () => {
  const rows = newAgentRows(profiles, {}, { claude: { on: true, account: 'gone' } })
  expect(rows[0]?.account).toBe('personal')
})

test('every login is checked: the agents’ own, and each profile’s', () => {
  expect(loginsToCheck(profiles)).toContainEqual({ agent: 'codex', configDir: '' })
  expect(loginsToCheck(profiles)).toContainEqual({ agent: 'claude', configDir: '/w/claude' })
  expect(isSignedIn(profiles, { 'claude::/w/claude': true }, 'claude', 'work')).toBe(true)
})

test('what is lacking is said one thing at a time', () => {
  const full = { name: 'web', folders: ['/w'], accounts: [{ agent: 'claude', id: 'work' }] }
  expect(newWorkspaceLacks(full, [])).toBeNull()
  expect(newWorkspaceLacks({ ...full, name: ' ' }, [])).toBe('Add a name')
  expect(newWorkspaceLacks(full, [{ name: 'web' }])).toBe('There is a workspace called that')
  expect(newWorkspaceLacks({ ...full, folders: [] }, [])).toBe('Add a folder')
  expect(newWorkspaceLacks({ ...full, accounts: [] }, [])).toBe('Turn on an agent')
})

test('a new workspace takes a color that is free', () => {
  expect(freeColor([])).toBe(WORKSPACE_COLORS[0]?.hex)
  expect(freeColor([{ color: WORKSPACE_COLORS[0]?.hex }])).toBe(WORKSPACE_COLORS[1]?.hex)
  expect(freeColor(WORKSPACE_COLORS.map(({ hex }) => ({ color: hex })))).toBe(
    WORKSPACE_COLORS[0]?.hex,
  )
})
