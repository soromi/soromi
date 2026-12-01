import { expect, test } from 'vitest'

import {
  accountChoices,
  boundAccounts,
  createSpaceMessage,
  updateSpaceMessage,
  workspaceFolderPaths,
} from './setup'

//Types
import type { AccountProfile, WorkspaceSummary } from '@soromi/protocol'

const profiles: AccountProfile[] = [
  { name: 'work', providers: { claude: { configDir: '~/.claude-work' } } },
  { name: 'codex-only', providers: { codex: {} } },
]

const workspace = (overrides: Partial<WorkspaceSummary> = {}): WorkspaceSummary => ({
  name: 'app',
  status: 'idle',
  root: '/code',
  folders: ['api', 'web'],
  accounts: [{ id: 'work', agent: 'claude' }],
  sessions: [],
  ...overrides,
})

test('a new workspace of one folder is that folder, whole, named after it', () => {
  expect(
    createSpaceMessage({ name: '', folders: ['/code/app/'], agent: 'claude', account: 'personal' }),
  ).toEqual({
    type: 'create-space',
    name: 'app',
    root: '/code/app',
    agent: 'claude',
    account: 'personal',
    folders: undefined,
  })
})

test('several folders share their common parent as the root', () => {
  const message = createSpaceMessage({
    name: 'mono',
    folders: ['/code/mono/api', '/code/mono/web'],
    agent: 'codex',
    account: 'personal',
  })
  expect(message).toMatchObject({ root: '/code/mono', folders: ['api', 'web'], name: 'mono' })
  expect(
    createSpaceMessage({ name: '', folders: [], agent: 'claude', account: 'personal' }),
  ).toBeNull()
})

test('an agent is offered the default account and the profiles that configure it', () => {
  expect(accountChoices(profiles, 'claude')).toEqual(['personal', 'work'])
  expect(accountChoices(profiles, 'grok')).toEqual(['personal'])
})

test('settings show a workspace as it is set up', () => {
  expect(workspaceFolderPaths(workspace({ folders: ['.'] }))).toEqual(['/code'])
  expect(workspaceFolderPaths(workspace())).toEqual(['/code/api', '/code/web'])
  expect(boundAccounts(workspace(), 'claude')).toEqual(['work'])
  expect(boundAccounts(workspace(), 'codex')).toEqual(['personal'])
})

test('saving keeps only the bindings an account can run, and a name only when it changed', () => {
  const message = updateSpaceMessage(
    workspace(),
    {
      name: 'app',
      folders: ['/code/api', '/code/web'],
      bindings: { claude: ['work'], codex: ['personal'], grok: ['personal'] },
      instructions: '  ',
    },
    profiles,
  )
  expect(message).toEqual({
    type: 'update-space',
    workspace: 'app',
    name: undefined,
    accounts: [{ id: 'work', agent: 'claude' }],
    folders: ['api', 'web'],
    root: '/code',
    instructions: undefined,
  })
  const renamed = updateSpaceMessage(
    workspace(),
    { name: 'billing', folders: ['/code/api'], bindings: {}, instructions: 'Be terse.' },
    profiles,
  )
  expect(renamed).toMatchObject({
    name: 'billing',
    root: '/code/api',
    folders: ['.'],
    instructions: 'Be terse.',
  })
})

test('the default account is kept beside others and where the workspace binds the agent', () => {
  const save = (bindings: Record<string, string[]>, accounts = workspace().accounts) =>
    updateSpaceMessage(
      workspace({ accounts }),
      { name: 'app', folders: ['/code/api', '/code/web'], bindings, instructions: '' },
      profiles,
    )
  // Added first, it becomes the default; added after, it is one a tab can move to.
  expect(save({ claude: ['personal', 'work'] })).toMatchObject({
    accounts: [
      { id: 'personal', agent: 'claude' },
      { id: 'work', agent: 'claude' },
    ],
  })
  expect(save({ claude: ['work', 'personal'] })).toMatchObject({
    accounts: [
      { id: 'work', agent: 'claude' },
      { id: 'personal', agent: 'claude' },
    ],
  })
  // Alone, it is kept for an agent the workspace binds, and left out for one it does not.
  expect(save({ claude: ['personal'], codex: ['personal'] })).toMatchObject({
    accounts: [{ id: 'personal', agent: 'claude' }],
  })
  // An account that does not configure the agent is still left out.
  expect(save({ claude: ['personal', 'codex-only'] })).toMatchObject({
    accounts: [{ id: 'personal', agent: 'claude' }],
  })
})
