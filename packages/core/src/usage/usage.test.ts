import { describe, expect, it } from 'vitest'

import {
  groupLoginUsage,
  loginUsageNote,
  usageAgentName,
  usageFill,
  usageGlance,
  usageLevel,
  usageManageUrl,
  usagePeak,
  usageResetShort,
  usageResets,
  usageSoonestReset,
  usageSummary,
  usageWindowLabel,
  usageWindowShort,
  workspaceLogins,
} from './usage'

import type { AgentUsage, LoginUsage } from '@soromi/protocol'

const claude: AgentUsage = {
  agent: 'claude',
  plan: 'max',
  windows: [
    { label: '5h', percent: 9.4, resetsAt: 10_000 },
    { label: '7d', percent: 23, resetsAt: 500_000 },
  ],
}
const codex: AgentUsage = { agent: 'codex', windows: [{ label: '5h', percent: 61.5 }] }
const signedOut: AgentUsage = { agent: 'codex', windows: [], note: 'Sign in again' }

describe('usage', () => {
  it('names the agents and their windows, keeping what it does not know', () => {
    expect(usageAgentName('claude')).toBe('Claude')
    expect(usageAgentName('grok')).toBe('Grok')
    expect(usageAgentName('other')).toBe('other')
    expect(usageWindowLabel('5h')).toBe('Session · 5h')
    expect(usageWindowLabel('7d')).toBe('Weekly')
    // The week on one model, as a Team seat may have it in place of the whole week.
    expect(usageWindowLabel('7d · Fable')).toBe('Weekly · Fable')
    expect(usageWindowLabel('30d')).toBe('30d')
    expect(usageManageUrl('codex')).toBe('https://chatgpt.com/codex/settings/usage')
    expect(usageManageUrl('grok')).toBeNull()
  })

  it('fills a bar from 0 to 1, whatever the percent', () => {
    expect(usageFill(42)).toBeCloseTo(0.42)
    expect(usageFill(130)).toBe(1)
    expect(usageFill(-3)).toBe(0)
  })

  it('tells room to spare from a window filling up or at its limit', () => {
    expect(usageLevel(0)).toBe('room')
    expect(usageLevel(79.9)).toBe('room')
    expect(usageLevel(80)).toBe('filling')
    expect(usageLevel(94.9)).toBe('filling')
    expect(usageLevel(95)).toBe('full')
    expect(usageLevel(140)).toBe('full')
  })

  it('says how long until a window rolls over', () => {
    expect(usageResets(1000, 1000)).toBe('Resets soon')
    expect(usageResets(1000, 2000)).toBe('Resets soon')
    expect(usageResets(45 * 60, 0)).toBe('Resets in 45m')
    expect(usageResets(3 * 3600 + 12 * 60, 0)).toBe('Resets in 3h 12m')
    expect(usageResets(2 * 86_400 + 4 * 3600 + 59, 0)).toBe('Resets in 2d 4h')
  })

  it('finds the first window to roll over', () => {
    expect(usageSoonestReset([codex, claude])).toBe(10_000)
    expect(usageSoonestReset([codex, signedOut])).toBeNull()
    expect(usageSoonestReset([])).toBeNull()
  })

  it('glances at each agent that reports a window, by its first', () => {
    expect(usageGlance([claude, codex, signedOut])).toEqual([
      { agent: 'claude', percent: 9 },
      { agent: 'codex', percent: 62 },
    ])
  })

  it('says the glance in words', () => {
    expect(usageSummary([claude, codex, signedOut])).toBe('Claude 9%, Codex 62%')
    expect(usageSummary([signedOut])).toBe('')
  })
})

describe('usage by login', () => {
  it('is said in few words', () => {
    expect(['5h', '7d', '7d · Fable', '30d'].map(usageWindowShort)).toEqual([
      '5h',
      'Weekly',
      'Fable',
      '30d',
    ])
    expect(usageResetShort(1000, 1000)).toBe('resets soon')
    expect(usageResetShort(3 * 3600 + 12 * 60, 0)).toBe('resets in 3h 12m')
    const friday = new Date(2026, 11, 4, 12).getTime() / 1000
    expect(usageResetShort(friday, friday - 2 * 86_400)).toBe('resets Fri')
    expect(usageResetShort(9 * 86_400 + 5, 0)).toBe('resets in 9d')
    expect(usagePeak(claude)).toBe(23)
    expect(usagePeak(signedOut)).toBeNull()
    expect(usagePeak(undefined)).toBeNull()
  })

  it('is the workspace’s, by what it binds and what its sessions run under', () => {
    expect(
      workspaceLogins({
        accounts: [{ id: 'bookr', agent: 'claude' }],
        sessions: [
          { account: 'bookr', agent: 'claude' },
          { account: 'Bookr2', agent: '/opt/bin/claude --verbose' },
        ],
      }),
    ).toEqual([
      { account: 'bookr', agent: 'claude' },
      { account: 'Bookr2', agent: 'claude' },
    ])
    expect(workspaceLogins(undefined)).toEqual([])
  })

  it('is grouped by account, the default one first', () => {
    const login = (account: string, agent: string, more: Partial<LoginUsage> = {}): LoginUsage => ({
      account,
      agent,
      signedIn: true,
      ...more,
    })
    const logins = [
      login('work', 'claude', { usage: claude }),
      login('personal', 'codex'),
      login('work', 'codex', { signedIn: false }),
    ]
    expect(groupLoginUsage(logins).map((group) => group.account)).toEqual(['personal', 'work'])
    const within = groupLoginUsage(logins, [{ account: 'work', agent: 'claude' }])
    expect(within).toEqual([{ account: 'work', logins: [logins[0]] }])
    expect(logins.map(loginUsageNote)).toEqual([
      null,
      'Not shared by Codex',
      'Sign in to see usage',
    ])
    expect(loginUsageNote(login('a', 'codex', { usage: signedOut }))).toBe('Sign in again')
  })
})
