import type { DirectoryEntry, IntegrationConnection } from '@soromi/core'
import type { Integration, IntegrationScope, WorkspaceSummary } from '@soromi/protocol'

//Config
import type { TextTone } from '@/config/theme'

export type EntryRowProps = {
  entry: DirectoryEntry
  onOpen: (key: string) => void
}

export type ItemRowProps = {
  item: Integration
  /** What it is of, beside how it is reached: its agent, say. */
  lead?: string
  /** A tap opens the integration's own screen; without it the row only shows. */
  onOpen?: (key: string) => void
}

export type ConnectionRowProps = {
  connection: IntegrationConnection
  /** The other workspaces that run under this login. */
  used: string[]
}

export type OthersProps = {
  /** What an account's agents have without it being the account's. */
  items: Integration[]
}

export type OtherGroupProps = {
  scope: IntegrationScope
  label: string
  items: Integration[]
}

export type WorkspaceIntegrationsProps = {
  workspace: WorkspaceSummary
}

export type AgentIntegrationsProps = {
  workspace: WorkspaceSummary
  agent: string
  /** The accounts it runs under here, the first being its sessions' own. */
  accounts: string[]
}

export type AccountIntegrationsProps = {
  workspace: WorkspaceSummary
  agent: string
  account: string
  /** Whether the account is named: an agent with one alone has it in its head. */
  head: boolean
}

export type IntegrationsConfig = {
  title: string
  intro: string
  readOnly: string
  connected: string
  /** Why nothing is listed. */
  loading: string
  offline: string
  empty: string
  missing: string
  custom: string
  connections: string
  open: string
  local: string
  remote: string
  tools: (count: number) => string
  toolList: string
  usedBy: (names: string) => string
  unused: string
  shared: (names: string, one: boolean) => string
  alone: string
  none: string
  asking: (agent: string) => string
  unmanaged: (agent: string) => string
  accounts: (count: number) => string
  /** Under a folded group, what it is. */
  hints: Partial<Record<IntegrationScope, string>>
  tones: Record<'ok' | 'warn' | 'bad' | 'off', TextTone>
}
