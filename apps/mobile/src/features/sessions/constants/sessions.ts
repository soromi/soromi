//Type
import type { SessionsConfig } from '../types'

export const SESSIONS: SessionsConfig = {
  detail: {
    thinking: 'Working…',
    'waiting-input': 'Waiting for you',
    blocked: 'Needs attention',
    done: 'Finished',
  },
  separator: ' · ',
  modes: {
    chat: 'Chat',
    terminal: 'Terminal',
  },
  agents: {
    one: 'agent working in the background',
    many: 'agents working in the background',
  },
  tally: {
    idle: 'Idle',
    running: ['thinking', 'waiting-input', 'blocked'],
  },
  group: {
    open: 'Show sessions',
    close: 'Hide sessions',
    settings: 'Workspace settings',
    more: 'More for this workspace',
  },
  count: { none: 'No sessions', one: 'session', many: 'sessions' },
  home: {
    attention: 'Needs you',
    workspaces: 'Workspaces',
    open: 'Opens its sessions',
  },
  attention: {
    clear: 'Clear',
    clearHint: 'Counts the finished ones as seen',
    done: 'All clear',
    doneMs: 2600,
    height: 72,
  },
  search: {
    placeholder: 'Search sessions',
    none: 'No session matches.',
    clear: 'Clear the search',
  },
  running: {
    one: 'session running',
    many: 'sessions running',
    hint: 'Shows which',
    title: 'Running now',
    tickMs: 1000,
  },
  days: {
    folded: ['older'],
    closeAll: 'Close all',
    confirm: {
      title: (count) => `Close ${count} idle ${count === 1 ? 'session' : 'sessions'}?`,
      message:
        'They stop and leave the list. Anything running, waiting or stuck is left alone, and what was said stays under Earlier conversations.',
      cancel: 'Cancel',
      confirm: (count) => `Close ${count}`,
    },
  },
  workspace: {
    sessions: 'Sessions',
    empty: 'Nothing here yet',
    emptyHint: 'Start a session above to get going.',
    field: { width: 280, height: 110 },
    missing: 'This workspace is no longer on your computer.',
  },
  earlier: {
    label: 'Earlier conversations',
    hint: 'Carry on one this workspace had before',
  },
  usage: {
    label: 'Usage',
    hint: 'How much of their plans the accounts have used',
  },
  reviews: {
    label: 'Code review',
    hint: 'The pull requests that want something of you',
  },
  create: {
    label: 'New session',
    title: 'New session with',
    mode: 'chat',
    waitMs: 10_000,
  },
  menu: {
    pin: 'Pin to top',
    unpin: 'Unpin',
    pinHint: 'Keeps it at the top of its workspace, here and on your computer.',
    rename: 'Rename',
    switchTo: { chat: 'Switch to chat', terminal: 'Switch to terminal' },
    switchHint: 'It restarts in the other mode on your computer, and the conversation carries on.',
    renameHint: 'Leave it empty to go back to the account’s name.',
    title: 'Session name',
    save: 'Save',
    close: 'Close session',
    closeHint: 'Ends it on your computer. Its conversation is kept there.',
  },
  empty: {
    online: 'No workspaces on your computer yet.',
    offline: 'Nothing to show while offline.',
    pick: 'Pick a session to open it here.',
  },
  view: {
    grid: 'Show as a grid',
    list: 'Show as a list',
  },
}
