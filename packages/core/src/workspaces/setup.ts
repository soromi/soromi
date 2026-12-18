//Utils
import { basename, deriveRootAndFolders } from './folders'

//Types
import type {
  AccountProfile,
  AgentAccount,
  ClientMessage,
  WorkspaceSummary,
} from '@soromi/protocol'

/** The agents a workspace can be set up with, in the order they are offered. */
export const SETUP_AGENTS = ['claude', 'codex', 'grok'] as const

/** The account an agent runs under when none was set up for it: the computer user's own login. */
export const DEFAULT_ACCOUNT = 'personal'

/** The accounts an agent can run under: the default one, then every profile that configures it. */
export function accountChoices(profiles: AccountProfile[], agent: string): string[] {
  return [
    ...new Set([
      DEFAULT_ACCOUNT,
      ...profiles.filter((p) => agent in p.providers).map((p) => p.name),
    ]),
  ]
}

/** What a new workspace is made of, as the form holding it has it. */
export interface NewWorkspace {
  /** What to call it; empty, it is named after its root folder. */
  name: string
  /** The folders it is made of, absolute. */
  folders: string[]
  agent: string
  account: string
  /** Every agent it is set up with and the account each runs under; left out, `agent` alone. */
  accounts?: AgentAccount[]
  /** Its color, `#rrggbb`. */
  color?: string
}

/**
 * The message that creates a workspace from what a form holds: its root is the folders' common
 * parent (one folder is its own root, whole), and each folder is relative to it.
 */
export function createSpaceMessage(form: NewWorkspace): ClientMessage | null {
  const { root, folders } = deriveRootAndFolders(form.folders)
  if (!root) return null
  const whole = folders.length === 1 && folders[0] === '.'
  return {
    type: 'create-space',
    name: form.name.trim() || basename(root),
    root,
    agent: form.agent.trim() || SETUP_AGENTS[0],
    account: form.account.trim() || DEFAULT_ACCOUNT,
    folders: whole ? undefined : folders,
    accounts: form.accounts,
    color: form.color,
  }
}

/** A workspace's folders as absolute paths, the way its settings show and edit them. */
export function workspaceFolderPaths(summary: WorkspaceSummary): string[] {
  return summary.folders.map((folder) =>
    folder === '.' ? summary.root : `${summary.root}/${folder}`,
  )
}

/** The agents a workspace's settings list: every one that can be set up, then any it binds besides. */
export function settingsAgents(summary: WorkspaceSummary | undefined): string[] {
  return [...new Set([...SETUP_AGENTS, ...(summary?.accounts.map((a) => a.agent) ?? [])])]
}

/**
 * The accounts a workspace binds to an agent, in order: its tabs run under the first, and a tab
 * can be moved to any of the others. An agent bound to none shows the default account.
 */
export function boundAccounts(summary: WorkspaceSummary | undefined, agent: string): string[] {
  const bound = summary?.accounts.filter((a) => a.agent === agent).map((a) => a.id) ?? []
  return bound.length > 0 ? bound : [DEFAULT_ACCOUNT]
}

/** A workspace's settings as a form holds them. */
export interface WorkspaceEdit {
  name: string
  folders: string[]
  /** The accounts each agent is bound to, in order. */
  bindings: Record<string, string[]>
  instructions: string
  /** Its color, `#rrggbb`; empty for none. Left out, the color is kept as it is. */
  color?: string
}

/**
 * The accounts an agent is saved bound to. The default account is the computer user's own login,
 * so every agent can run under it; any other has to configure the agent. The form shows an agent
 * the workspace does not bind with the default account alone, and that is left unbound, so saving
 * any change (a folder, the name) never binds an agent nobody set up.
 */
function savedBindings(
  workspace: WorkspaceSummary,
  agent: string,
  ids: string[],
  profiles: AccountProfile[],
): string[] {
  const runnable = ids.filter(
    (id) =>
      id === DEFAULT_ACCOUNT || profiles.find((p) => p.name === id)?.providers?.[agent] != null,
  )
  const unset =
    runnable.length === 1 &&
    runnable[0] === DEFAULT_ACCOUNT &&
    !workspace.accounts.some((a) => a.agent === agent)
  return unset ? [] : runnable
}

/** The message that saves a workspace's settings (see `savedBindings` for its accounts). */
export function updateSpaceMessage(
  workspace: WorkspaceSummary,
  edit: WorkspaceEdit,
  profiles: AccountProfile[],
): ClientMessage {
  const accounts: AgentAccount[] = Object.entries(edit.bindings).flatMap(([agent, ids]) =>
    savedBindings(workspace, agent, ids, profiles).map((id) => ({ id, agent })),
  )
  const { root, folders } = deriveRootAndFolders(edit.folders)
  const name = edit.name.trim()
  return {
    type: 'update-space',
    workspace: workspace.name,
    name: name && name !== workspace.name ? name : undefined,
    accounts,
    folders,
    root,
    instructions: edit.instructions.trim() || undefined,
    color: edit.color,
  }
}
