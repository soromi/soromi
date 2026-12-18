// Transport
export { LocalWebSocketTransport } from './transport/local-websocket-transport'
export { RelayTransport } from './transport/relay-transport'
export { RoutedTransport } from './transport/routed-transport'
export { relayClose } from './transport/web-socket-transport'

// Store (daemon-mirrored state)
export { accountFolder, accountNameProblem, withLogin } from './accounts/profiles'
export { BLANK_PAGE, browserTabLabel, completeAddress } from './browser/address'
export { accountLogin, isSigningIn, loginKey } from './accounts/sign-in'
export { agentLogKey, createClientStore } from './store/client-store'
export { applyServerMessage } from './store/apply-message'
export { deferredFiles } from './store/chat-log'

export {
  accountNameTaken,
  accountViews,
  joinNames,
  loginFolder,
  withoutLogin,
  workspacesUsing,
} from './accounts/accounts'
export type { AccountLogin, AccountView } from './accounts/accounts'
export {
  accountIntegrationsLine,
  availableIntegrations,
  directoryLine,
  freeName,
  integrationDirectory,
  integrationKey,
  integrationLogins,
  matchesSearch,
  needsAttention,
} from './integrations/directory'
export type { DirectoryEntry, IntegrationConnection } from './integrations/directory'
export {
  FILLING_PERCENT,
  FULL_PERCENT,
  groupLoginUsage,
  loginUsageNote,
  sameLogin,
  usagePeak,
  usageResetShort,
  usageWindowShort,
  workspaceLogins,
} from './usage/usage'
export type { Login } from './usage/usage'

// Look
export {
  CALM_FIELD,
  DOT_FIELD_BAYER,
  PREVIEW_FIELD,
  WORKING_FIELD,
  dotFieldAt,
} from './look/dot-field'
export type { DotFieldFrame, DotFieldPreset } from './look/dot-field'

// Chat
export { WORKING_WORDS, WORKING_WORD_MS, formatElapsed, formatTokens } from './chat/working'
export {
  contextLimit,
  effortLabel,
  modelSummary,
  modelsFor,
  modelName,
  defaultModelLine,
  normalizeModelCatalog,
  selectedEffort,
  selectedModel,
} from './chat/models'
export { PERMISSION_MODES, permissionLabel } from './chat/permissions'
export { CONTEXT_WARN_PERCENT, contextPercent, isContextFilling } from './chat/context'
export { runningAgents, sessionStatus } from './sessions/status'
export {
  RECENT_IDLE,
  arrangeSessions,
  groupSessions,
  localDayStart,
  needsYou,
  runningFor,
  runningSessions,
  searchSessions,
  sessionAge,
  workspaceInitials,
  sessionLabel,
  viewedStatus,
} from './sessions/list'
export type {
  FoundSession,
  NeedsYou,
  SeenSessions,
  SessionBucket,
  SessionGroup,
} from './sessions/list'
export {
  CONVERSATION_SEARCH_MS,
  conversationAge,
  conversationQuery,
  isStaleList,
  openTabOf,
} from './sessions/conversations'
export {
  USAGE_REFRESH_MS,
  usageAgentName,
  usageFill,
  usageGlance,
  usageLevel,
  usageManageUrl,
  usageResets,
  usageSoonestReset,
  usageSummary,
  usageWindowLabel,
} from './usage/usage'
export { buildRows } from './chat/rows'
export { commandText, matchCommands, slashQuery } from './chat/slash'
export {
  diffStat,
  summarizeTools,
  toolDiff,
  toolHasBody,
  toolInput,
  toolOpensByDefault,
  toolState,
  toolTarget,
  toolVerb,
} from './chat/tools'
export {
  agentLabel,
  agentOptionKey,
  agentOptionsFor,
  isCurrentAgent,
  sessionAgentFor,
} from './chat/agents'

// Files
export { flattenTree, unlistedDirs } from './files/tree'
export { fileType } from './files/file-type'

// Git
export { groupChanges, splitPath } from './git/changes'
export { isBinaryDiff, parseDiff } from './git/diff'
export { repoKey, repoLabel, repoToShow } from './git/repos'

// Pairing
export { parsePairingCode } from './pairing/pairing-code'

// Workspaces (setting one up, and its settings)
export { basename, deriveRootAndFolders } from './workspaces/folders'
export {
  DEFAULT_ACCOUNT,
  SETUP_AGENTS,
  accountChoices,
  boundAccounts,
  createSpaceMessage,
  settingsAgents,
  updateSpaceMessage,
} from './workspaces/setup'
export {
  freeColor,
  isSignedIn,
  loginsToCheck,
  newAgentAccounts,
  newAgentRows,
  newWorkspaceLacks,
  withNewAgent,
} from './workspaces/new'
export type { NewAgentRow, NewAgents } from './workspaces/new'
export {
  WORKSPACE_COLORS,
  isWorkspaceColor,
  tint,
  workspaceColor,
} from './workspaces/color'
export {
  DEFAULT_REVIEW_TEMPLATE,
  REVIEW_SAMPLE,
  REVIEW_TEMPLATE_VARS,
  githubMarkdown,
  groupPullRequests,
  pullGroupOf,
  pullNumberOf,
  pullStatus,
  pullsNeedingMe,
  renderReviewTemplate,
  repoNameOf,
  reviewPrompt,
  reviewVarsOf,
  searchPullRequests,
} from './review/pulls'
export type { PullGroup, PullGroupId, PullTone, ReviewVar, ReviewVars } from './review/pulls'
export { workspaceFolderPaths } from './workspaces/setup'
export type { NewWorkspace, WorkspaceEdit } from './workspaces/setup'
export {
  EMPTY_INTEGRATION_FORM,
  INTEGRATION_AGENTS,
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
  integrationCanLogin,
  integrationDetail,
  integrationMark,
  integrationStatusLabel,
  integrationsKey,
  isIntegrationAgent,
  parseIntegrationJson,
  specFromForm,
  splitArgs,
  transportsFor,
} from './integrations/integrations'
export type {
  IntegrationAgent,
  ArgDraft,
  IntegrationDraft,
  IntegrationForm,
  KeyValue,
  ValueDraft,
} from './integrations/integrations'
export {
  applicable,
  firstWay,
  isRequirementBusy,
  missingRequirements,
  requirementLine,
  requirementsOf,
  specOnMachine,
} from './integrations/requirements'
export { integrationApp, integrationBrand } from './integrations/brand'
export type { BrandHints, IntegrationBrand } from './integrations/brand'
export { INTEGRATION_CATALOG, integrationPreset } from './integrations/catalog'
export type { IntegrationAuth, IntegrationPreset, PresetParam } from './integrations/catalog'

export type { Transport } from './transport/transport'
export type { RelayConfig } from './transport/relay-transport'
export type { RoutedConfig } from './transport/routed-transport'
export type { TransportOptions } from './transport/web-socket-transport'
export type {
  AgentLog,
  AppUpdate,
  ClientState,
  ClientStore,
  ClientStoreOptions,
  Conversations,
  KeyValueStorage,
  ModelsRefresh,
  WorkspaceInfo,
} from './store/client-store'
export type { DeferredFile } from './store/chat-log'
export type { UsageLevel } from './usage/usage'
export type { ModelCatalog, ModelOption, ProviderModels } from './chat/models'
export type { PermissionChoice } from './chat/permissions'
export type { ChatRow } from './chat/rows'
export type { ToolDiffLine, ToolItem, ToolResult, ToolState } from './chat/tools'
export type { AgentOption, SessionAgent } from './chat/agents'
export type { Pairing, PairingError, ParsedPairing } from './pairing/pairing-code'
export type { FileNode, TreeState } from './files/tree'
export type { FileKind, FileType } from './files/file-type'
export type { GroupedChanges } from './git/changes'
export type { DiffRow } from './git/diff'
