//Type
import type { IntegrationsConfig } from '../types'

export const INTEGRATIONS: IntegrationsConfig = {
  title: 'Integrations',
  intro: 'What the agents on your computer can use, by account.',
  readOnly:
    'Only to look at from here. Connect, change or remove them in Settings on the computer.',
  connected: 'Connected',
  loading: 'Asking the agents…',
  offline: 'Not connected to the computer. Integrations show once it is.',
  empty: 'No account has any yet. Connect one in Settings on the computer.',
  missing: 'No account has this one any more.',
  custom: 'Custom integration',
  connections: 'Connected in',
  open: 'Shows the accounts it is connected in',
  local: 'Local command',
  remote: 'Remote',
  tools: (count) => `${count} ${count === 1 ? 'tool' : 'tools'}`,
  toolList: 'Tools',
  usedBy: (names) => `Used by ${names}`,
  unused: 'Not used by any workspace yet',
  shared: (names, one) => `Shared with ${names}, which ${one ? 'uses' : 'use'} the same account.`,
  alone: 'Only this workspace uses this account.',
  none: 'None yet.',
  asking: (agent) => `Asking ${agent}…`,
  unmanaged: (agent) => `Soromi doesn’t manage integrations for ${agent} yet.`,
  accounts: (count) => `${count} accounts`,
  hints: {
    project:
      'These work only in sessions in that folder; one from a shared .mcp.json, below it too.',
    connector: 'These come with the claude.ai account this is signed in to, and are managed there.',
    plugin: 'These come with plugins the agent has installed.',
  },
  tones: { ok: 'action', warn: 'warn', bad: 'danger', off: 'muted' },
}
