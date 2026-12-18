import {
  INTEGRATION_AGENTS,
  integrationDirectory,
  integrationKey,
  settingsAgents,
  workspaceFolderPaths,
} from '@soromi/core'

//Config
import { routes } from '@/config/router'

//Type
import type { DirectoryEntry } from '@soromi/core'
import type { AccountProfile, Integration, WorkspaceSummary } from '@soromi/protocol'
import type { Href } from 'expo-router'

/** Where every integration is listed. */
export const getIntegrationsHref = (): Href => routes.app.integrations

/** Where one integration is shown, with the accounts it is connected in. */
export const getIntegrationHref = (key: string): Href => ({
  pathname: routes.app.integration,
  params: { key },
})

export const getEntryKey = (entry: DirectoryEntry): string => entry.key

/** One integration of the directory, by its key. */
export const findEntry = (
  profiles: AccountProfile[],
  lists: Record<string, { items: Integration[] }>,
  key: string,
): DirectoryEntry | undefined =>
  integrationDirectory(profiles, lists).find((entry) => entry.key === key)

/** The account's own integrations, and those its agents have from elsewhere. */
export const splitItems = (
  items: Integration[],
): { own: Integration[]; others: Integration[] } => ({
  own: items.filter((item) => item.scope === 'account'),
  others: items.filter((item) => item.scope !== 'account'),
})

/** Whether a project's integration is for a folder: the project is it, or above it. Told as `~/…`. */
export const isFor = (item: Integration, folder: string): boolean => {
  const project = item.project ?? ''
  const below = folder.replace(/^\/(Users|home)\/[^/]+(?=\/|$)/, '~')

  return [folder, below].some((path) => path === project || path.startsWith(`${project}/`))
}

/** What of an account's list is a workspace's: a project's only when it is for one of its folders. */
export const getWorkspaceItems = (
  workspace: WorkspaceSummary,
  items: Integration[],
): Integration[] => {
  const folders = workspaceFolderPaths(workspace)

  return items.filter(
    (item) => item.scope !== 'project' || folders.some((folder) => isFor(item, folder)),
  )
}

/** The agents a workspace's integrations are shown for: those managed here, and any it runs. */
export const getIntegrationAgents = (workspace: WorkspaceSummary): string[] => {
  const bound = workspace.accounts.map((account) => account.agent)

  return settingsAgents(workspace).filter(
    (agent) => (INTEGRATION_AGENTS as readonly string[]).includes(agent) || bound.includes(agent),
  )
}

/** The most tools any of an integration's connections is known to offer. */
export const getTools = (entry: DirectoryEntry): string[] =>
  entry.connections
    .map(({ item }) => item.tools ?? [])
    .reduce((most, tools) => (tools.length > most.length ? tools : most), [])

export const getItemKey = (item: Integration): string => integrationKey(item)
