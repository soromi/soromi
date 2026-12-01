// What every client shares lives in `@soromi/core` (transport, store, pairing). This package binds
// it to React and the DOM for the desktop: the store as a hook, the transport as context, and the
// xterm terminal.

// Transport
export { LocalWebSocketTransport, RelayTransport } from '@soromi/core'
export { TransportProvider, useTransport } from './transport/transport-context'
export { browserClientId } from './transport/client-id'

// Terminal
export { TerminalSurface } from './terminal/terminal-surface'
export { TakeoverBar } from './terminal/takeover'

// Store (daemon-mirrored state)
export { useClientStore } from './store/client-store'
export {
  BLANK_PAGE,
  CONVERSATION_SEARCH_MS,
  browserTabLabel,
  completeAddress,
  accountFolder,
  accountNameProblem,
  agentLabel,
  agentLogKey,
  agentOptionKey,
  agentOptionsFor,
  isCurrentAgent,
  isSigningIn,
  loginKey,
  applyServerMessage,
  arrangeSessions,
  basename,
  conversationAge,
  conversationQuery,
  deferredFiles,
  deriveRootAndFolders,
  groupChanges,
  isStaleList,
  needsYou,
  openTabOf,
  repoKey,
  repoLabel,
  repoToShow,
  runningAgents,
  DEFAULT_REVIEW_TEMPLATE,
  REVIEW_SAMPLE,
  REVIEW_TEMPLATE_VARS,
  githubMarkdown,
  groupPullRequests,
  groupSessions,
  renderReviewTemplate,
  reviewVarsOf,
  pullGroupOf,
  pullNumberOf,
  pullsNeedingMe,
  repoNameOf,
  reviewPrompt,
  searchPullRequests,
  runningFor,
  runningSessions,
  searchSessions,
  sessionAge,
  sessionAgentFor,
  sessionLabel,
  sessionStatus,
  splitPath,
  workspaceInitials,
  updateSpaceMessage,
  tint,
  WORKSPACE_COLORS,
  workspaceColor,
  viewedStatus,
} from '@soromi/core'

// Hooks
export { useUsage } from './hooks/use-usage'

export type {
  AppUpdate,
  ModelsRefresh,
  NeedsYou,
  ProviderModels,
  RelayConfig,
  PullGroup,
  PullGroupId,
  ReviewVar,
  ReviewVars,
  SeenSessions,
  SessionBucket,
  SessionGroup,
  Transport,
  WorkspaceInfo,
} from '@soromi/core'
/** The colors a terminal is drawn in (`TerminalSurface`'s `theme`). */
export type { ITheme as TerminalTheme } from '@xterm/xterm'
