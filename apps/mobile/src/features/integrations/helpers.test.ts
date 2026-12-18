import { expect, test } from 'vitest'

import { getIntegrationAgents, getTools, getWorkspaceItems, isFor, splitItems } from './helpers'

//Type
import type { Integration, WorkspaceSummary } from '@soromi/protocol'

const item = (name: string, extra: Partial<Integration> = {}): Integration => ({
  id: name,
  name,
  scope: 'account',
  source: '',
  transport: 'http',
  enabled: true,
  status: 'connected',
  args: [],
  headers: [],
  env: [],
  extras: [],
  offIn: [],
  revision: '',
  ...extra,
})

const workspace = (folders: string[], agents: string[] = []): WorkspaceSummary => ({
  name: 'web',
  status: 'idle',
  root: '/Users/sam/code/web',
  folders,
  accounts: agents.map((agent) => ({ id: 'work', agent })),
  sessions: [],
})

test('a project’s integration is for its folder and what is under it', () => {
  const project = item('db', { scope: 'project', project: '~/code/web' })
  expect(isFor(project, '/Users/sam/code/web')).toBe(true)
  expect(isFor(project, '/Users/sam/code/web/api')).toBe(true)
  expect(isFor(project, '/Users/sam/code/website')).toBe(false)
})

test('a workspace has the account’s, and the projects’ that are for its folders', () => {
  const items = [
    item('linear'),
    item('here', { scope: 'project', project: '~/code/web' }),
    item('there', { scope: 'project', project: '~/code/other' }),
    item('drive', { scope: 'connector' }),
  ]
  const own = getWorkspaceItems(workspace(['.']), items)

  expect(own.map((one) => one.name)).toEqual(['linear', 'here', 'drive'])
  expect(splitItems(own).own.map((one) => one.name)).toEqual(['linear'])
  expect(splitItems(own).others).toHaveLength(2)
})

test('an agent not managed here shows only where the workspace runs it', () => {
  expect(getIntegrationAgents(workspace(['.']))).toEqual(['claude', 'codex'])
  expect(getIntegrationAgents(workspace(['.'], ['grok']))).toContain('grok')
})

test('an integration’s tools are those of the connection that knows most', () => {
  const connection = (tools?: string[]) => ({
    agent: 'claude',
    account: 'work',
    item: item('linear', { tools }),
  })
  const entry = { key: 'linear', name: 'Linear', sample: item('linear') }

  expect(getTools({ ...entry, connections: [connection(), connection(['a', 'b'])] })).toEqual([
    'a',
    'b',
  ])
  expect(getTools({ ...entry, connections: [] })).toEqual([])
})
