import { describe, expect, it } from 'vitest'

import {
  accountIntegrationsLine,
  availableIntegrations,
  directoryLine,
  freeName,
  integrationDirectory,
  integrationLogins,
  matchesSearch,
} from './directory'

import type { AccountProfile, Integration } from '@soromi/protocol'

const profiles: AccountProfile[] = [
  { name: 'bookr', providers: { claude: { configDir: '~/.b' }, codex: { configDir: '~/.c' } } },
  { name: 'x', providers: { grok: {} } },
]
const item = (name: string, over: Partial<Integration> = {}): Integration => ({
  id: name,
  name,
  scope: 'account',
  source: '',
  transport: 'stdio',
  args: [],
  headers: [],
  env: [],
  extras: [],
  offIn: [],
  revision: '',
  enabled: true,
  status: 'connected',
  ...over,
})
const linear = (name: string, over: Partial<Integration> = {}) =>
  item(name, {
    transport: 'http',
    url: { value: 'https://mcp.linear.app/mcp', hidden: false },
    ...over,
  })
const lists = {
  'claude/personal': { items: [item('tablepro'), item('claude.ai Docs', { scope: 'connector' })] },
  'claude/bookr': { items: [linear('linear-bookr'), item('TablePro', { status: 'failed' })] },
  'codex/bookr': { items: [linear('linear', { status: 'needs_login' })] },
}

describe('the directory', () => {
  it('has every login an integration can be connected to', () => {
    expect(integrationLogins(profiles)).toEqual([
      { agent: 'claude', account: 'personal' },
      { agent: 'claude', account: 'bookr' },
      { agent: 'codex', account: 'personal' },
      { agent: 'codex', account: 'bookr' },
    ])
  })

  it('gathers the same integration from every account, whatever it was named there', () => {
    const entries = integrationDirectory(profiles, lists)
    expect(entries.map((entry) => [entry.name, entry.connections.length])).toEqual([
      ['Linear', 2],
      ['tablepro', 2],
    ])
    expect(entries.map(directoryLine)).toEqual([
      { text: 'Needs sign-in in bookr', warn: true },
      { text: "Couldn't start in bookr", warn: true },
    ])
    const free = availableIntegrations(entries).map((preset) => preset.id)
    expect(free).not.toContain('linear')
    expect(free).toContain('sentry')
  })

  it('says which accounts have one that stands well, and does not mind one turned off', () => {
    const [entry] = integrationDirectory(profiles, {
      'claude/personal': { items: [linear('linear')] },
      'claude/bookr': { items: [linear('linear', { status: 'needs_login', enabled: false })] },
      'codex/bookr': { items: [linear('linear')] },
    })
    expect(entry && directoryLine(entry)).toEqual({ text: 'personal and bookr', warn: false })
  })

  it('finds by name or what it is for, and names a second one apart', () => {
    expect(matchesSearch(' LIN', 'Linear', 'Issues')).toBe(true)
    expect(matchesSearch('pages', 'Linear', 'Issues')).toBe(false)
    expect(freeName('linear', [])).toBe('linear')
    expect(freeName('linear', ['linear', 'linear-2'])).toBe('linear-3')
  })

  it('sums up an account', () => {
    expect(accountIntegrationsLine('bookr', ['claude', 'codex'], lists)?.text).toBe(
      '2 need attention',
    )
    expect(accountIntegrationsLine('bookr', ['codex'], lists)?.text).toBe('1 needs sign-in')
    expect(accountIntegrationsLine('personal', ['claude'], lists)?.text).toBe('1 integration')
    expect(accountIntegrationsLine('new', ['claude'], lists)).toBeUndefined()
    expect(accountIntegrationsLine('new', [], lists)?.text).toBe('No integrations')
  })
})
