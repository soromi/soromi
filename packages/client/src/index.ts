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
  pullStatus,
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
  freeColor,
  isSignedIn,
  loginsToCheck,
  newAgentAccounts,
  newAgentRows,
  newWorkspaceLacks,
  withNewAgent,
  workspaceColor,
  viewedStatus,
} from '@soromi/core'
export {
  EMPTY_INTEGRATION_FORM,
  INTEGRATION_AGENTS,
  INTEGRATION_CATALOG,
  agentTakesPreset,
  agentTakesTransport,
  draftOf,
  draftProblem,
  editOf,
  formFromPreset,
  formProblem,
  integrationNameFix,
  groupIntegrations,
  integrationAccounts,
  applicable,
  firstWay,
  isRequirementBusy,
  missingRequirements,
  requirementLine,
  requirementsOf,
  specOnMachine,
  integrationApp,
  integrationBrand,
  integrationCanLogin,
  integrationDetail,
  integrationMark,
  integrationPreset,
  integrationStatusLabel,
  integrationsKey,
  isIntegrationAgent,
  parseIntegrationJson,
  specFromForm,
  splitArgs,
  transportsFor,
} from '@soromi/core'
export type {
  IntegrationAgent,
  IntegrationAuth,
  ArgDraft,
  BrandHints,
  IntegrationDraft,
  IntegrationForm,
  IntegrationPreset,
  ValueDraft,
  KeyValue,
  PresetParam,
} from '@soromi/core'

// Hooks
export { useLoginUsage } from './hooks/use-login-usage'
export { savedModelOf, useSavedModels } from './hooks/use-saved-models'

export type {
  AppUpdate,
  ModelsRefresh,
  NeedsYou,
  ProviderModels,
  RelayConfig,
  PullGroup,
  PullGroupId,
  PullTone,
  NewAgentRow,
  NewAgents,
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

// Accounts, the integrations directory, and usage by login
export {
  accountIntegrationsLine,
  accountNameTaken,
  accountViews,
  availableIntegrations,
  directoryLine,
  FILLING_PERCENT,
  freeName,
  FULL_PERCENT,
  groupLoginUsage,
  integrationDirectory,
  integrationKey,
  integrationLogins,
  joinNames,
  loginFolder,
  loginUsageNote,
  matchesSearch,
  needsAttention,
  sameLogin,
  usagePeak,
  usageResetShort,
  usageWindowShort,
  withoutLogin,
  workspaceLogins,
  workspacesUsing,
} from '@soromi/core'
export type {
  AccountLogin,
  AccountView,
  DirectoryEntry,
  IntegrationConnection,
  Login,
} from '@soromi/core'
export { createSpaceMessage } from '@soromi/core'
export { defaultModelLine, modelName, modelsFor } from '@soromi/core'
export { SETUP_AGENTS, accountChoices, withLogin } from '@soromi/core'
export { boundAccounts, settingsAgents, workspaceFolderPaths } from '@soromi/core'
