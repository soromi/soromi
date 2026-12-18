import {
  DEFAULT_ACCOUNT,
  basename,
  boundAccounts,
  workspaceColor,
  workspaceFolderPaths,
} from '@soromi/core'

//Config
import { routes } from '@/config/router'

//Constants
import { WORKSPACES } from './constants/workspaces'

//Type
import type { WorkspaceEdit } from '@soromi/core'
import type { AccountProfile, WorkspaceSummary } from '@soromi/protocol'
import type { Href } from 'expo-router'
import type { Swatch } from './types'

/** Where a new workspace is set up. */
export const getNewWorkspaceHref = (): Href => routes.app.newWorkspace

/** A folder inside another, by its name. */
export const getChildPath = (parent: string, name: string): string =>
  parent === '/' ? `/${name}` : `${parent.replace(/\/+$/, '')}/${name}`

/** The folders with one more, unless it is already there (a trailing slash makes no difference). */
export const withFolder = (folders: string[], path: string): string[] => {
  const clean = (folder: string) => folder.replace(/\/+$/, '') || '/'

  return folders.some((folder) => clean(folder) === clean(path)) ? folders : [...folders, path]
}

export const withoutFolder = (folders: string[], path: string): string[] =>
  folders.filter((folder) => folder !== path)

/** The accounts an agent could be bound to besides the ones it is: those that configure it. */
export const getSpareAccounts = (
  profiles: AccountProfile[],
  agent: string,
  chosen: string[],
): string[] =>
  profiles
    .filter((profile) => agent in profile.providers && !chosen.includes(profile.name))
    .map((profile) => profile.name)

/** An agent bound to one more account, after the ones it has. */
export const withAccount = (
  bindings: Record<string, string[]>,
  agent: string,
  account: string,
): Record<string, string[]> => {
  const chosen = bindings[agent] ?? [DEFAULT_ACCOUNT]
  if (chosen.includes(account)) return bindings

  return { ...bindings, [agent]: [...chosen, account] }
}

/** An agent no longer bound to an account. One is always left: the default, if none else. */
export const withoutAccount = (
  bindings: Record<string, string[]>,
  agent: string,
  account: string,
): Record<string, string[]> => {
  const rest = (bindings[agent] ?? []).filter((one) => one !== account)

  return { ...bindings, [agent]: rest.length > 0 ? rest : [DEFAULT_ACCOUNT] }
}

/**
 * What a new workspace is called once its folders change: its first folder's name, as long as it
 * was not named otherwise.
 */
export const getNamed = (name: string, before: string[], after: string[]): string => {
  const was = before[0] ? basename(before[0]) : ''
  if (name.trim() !== '' && name !== was) return name

  return after[0] ? basename(after[0]) : ''
}

/** The colours to give a workspace, with the one it has when that is none of them. */
export const toSwatches = (colors: readonly Swatch[], color: string): Swatch[] =>
  colors.some((one) => one.hex === color)
    ? [...colors]
    : [...colors, { hex: color, label: WORKSPACES.color.custom }]

/** Where the computer's accounts are listed, and where one is shown. */
export const getAccountsHref = (): Href => routes.app.accounts

export const getAccountHref = (name: string): Href => ({
  pathname: routes.app.account,
  params: { name },
})

/** What a workspace's settings start from: how it is set up now, as the form edits it. */
export const toWorkspaceEdit = (
  summary: WorkspaceSummary,
  name: string,
  agents: string[],
): WorkspaceEdit => ({
  name,
  folders: workspaceFolderPaths(summary),
  bindings: Object.fromEntries(agents.map((agent) => [agent, boundAccounts(summary, agent)])),
  instructions: summary.instructions ?? '',
  color: workspaceColor(summary.name, summary.color),
})

const sameList = (a: string[], b: string[]): boolean =>
  a.length === b.length && a.every((value, index) => value === b[index])

/** Whether the form says anything other than what it started from: what there is to save. */
export const isEdited = (start: WorkspaceEdit, edit: WorkspaceEdit): boolean => {
  if (start.name.trim() !== edit.name.trim()) return true
  if (start.instructions.trim() !== edit.instructions.trim()) return true
  if (start.color !== edit.color) return true
  if (!sameList(start.folders, edit.folders)) return true
  const agents = new Set([...Object.keys(start.bindings), ...Object.keys(edit.bindings)])

  return [...agents].some(
    (agent) => !sameList(start.bindings[agent] ?? [], edit.bindings[agent] ?? []),
  )
}
