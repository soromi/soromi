import { expect, test } from 'vitest'

import { getLineLabel, getPeak, getPlanLabel, getResetText, toAccounts } from './helpers'

const login = (account: string, agent: string, ...percents: number[]) => ({
  account,
  agent,
  signedIn: true,
  usage: { agent, windows: percents.map((percent) => ({ label: '5h', percent })) },
})

test('a plan is written as a name', () => {
  expect(getPlanLabel('max')).toBe('Max')
  expect(getPlanLabel('chatgpt_plus')).toBe('Chatgpt Plus')
})

test('a window says when it rolls over, if the computer did', () => {
  const now = 1_700_000_000
  expect(getResetText({ label: '5h', percent: 9, resetsAt: now + 3600 }, now)).toBe(
    'Resets in 1h 0m',
  )
  expect(getResetText({ label: '5h', percent: 9 }, now)).toBeNull()
})

test('a workspace shows the accounts it runs under, and all of them when asked', () => {
  const usage = [login('work', 'claude', 9), login('personal', 'codex', 40)]
  const mine = [{ account: 'work', agent: 'claude' }]

  expect(toAccounts(usage, mine, false).map((one) => one.account)).toEqual(['work'])
  expect(toAccounts(usage, mine, true).map((one) => one.account)).toEqual(['personal', 'work'])
})

test('the line says the login of the session in front', () => {
  const usage = [login('work', 'claude', 9, 41.7)]
  const mine = { account: 'work', agent: 'claude' }

  expect(getPeak(usage, mine)).toBe(42)
  expect(getPeak(usage, { account: 'work', agent: 'codex' })).toBeNull()
  expect(getLineLabel(mine, 42)).toBe('Usage: work, Claude 42%')
  expect(getLineLabel(mine, null)).toBe('Usage: work, Claude')
})
