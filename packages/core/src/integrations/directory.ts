//Utils
import { joinNames } from '../accounts/accounts'
import { integrationBrand } from './brand'
import { INTEGRATION_CATALOG, type IntegrationPreset } from './catalog'
import { INTEGRATION_AGENTS, integrationAccounts, integrationsKey } from './integrations'

//Types
import type { AccountProfile, Integration } from '@soromi/protocol'

/** One account's own copy of an integration, under one agent. */
export interface IntegrationConnection {
  agent: string
  account: string
  item: Integration
}

/** An integration as the directory has it: what it is, and every account it is connected in. */
export interface DirectoryEntry {
  key: string
  name: string
  /** The one of the catalog it is, when it is one. */
  preset?: IntegrationPreset
  /** One of its connections, to draw its tile from. */
  sample: Integration
  connections: IntegrationConnection[]
}

/** Every agent under every account that has it: where an integration can be connected. */
export function integrationLogins(
  profiles: AccountProfile[],
): { agent: string; account: string }[] {
  return INTEGRATION_AGENTS.flatMap((agent) =>
    integrationAccounts(profiles, agent).map((account) => ({ agent, account })),
  )
}

/** What tells one integration from another across accounts: what it is, whatever each account
 * named it; or else its name. */
export function integrationKey(item: Integration): string {
  const brand = integrationBrand(item)
  return brand ? brand.id : `name:${item.name.toLowerCase()}`
}

const presetOf = (key: string) => INTEGRATION_CATALOG.find((preset) => preset.id === key)

/** The accounts' integrations, each once with all its connections, by name. */
export function integrationDirectory(
  profiles: AccountProfile[],
  lists: Record<string, { items: Integration[] }>,
): DirectoryEntry[] {
  const entries = new Map<string, DirectoryEntry>()
  for (const { agent, account } of integrationLogins(profiles)) {
    for (const item of lists[integrationsKey(agent, account)]?.items ?? []) {
      if (item.scope !== 'account') continue
      const key = integrationKey(item)
      const preset = presetOf(key)
      const entry = entries.get(key) ?? {
        key,
        name: preset?.name ?? item.name,
        preset,
        sample: item,
        connections: [],
      }
      entry.connections.push({ agent, account, item })
      entries.set(key, entry)
    }
  }
  return [...entries.values()].sort((a, b) => a.name.localeCompare(b.name))
}

/** The catalog's integrations no account has yet. */
export function availableIntegrations(directory: DirectoryEntry[]): IntegrationPreset[] {
  return INTEGRATION_CATALOG.filter((preset) => !directory.some((entry) => entry.key === preset.id))
}

/** Whether a connection wants the person: to sign in, or because it could not be reached. */
export const needsAttention = (item: Integration) =>
  item.enabled && (item.status === 'needs_login' || item.status === 'failed')

/** A line on an integration's connections: what wants the person, or else the accounts. */
export function directoryLine(entry: DirectoryEntry): { text: string; warn: boolean } {
  const stuck = entry.connections.filter(({ item }) => needsAttention(item))
  const [first] = stuck
  if (stuck.length === 1 && first) {
    const what = first.item.status === 'needs_login' ? 'Needs sign-in' : "Couldn't start"
    return { text: `${what} in ${first.account}`, warn: true }
  }
  if (stuck.length > 1) return { text: `${stuck.length} need attention`, warn: true }
  return {
    text: joinNames([...new Set(entry.connections.map(({ account }) => account))]),
    warn: false,
  }
}

/** Whether what is searched for is in any of the words. */
export function matchesSearch(search: string, ...words: string[]): boolean {
  const wanted = search.trim().toLowerCase()
  return !wanted || words.some((word) => word.toLowerCase().includes(wanted))
}

/** A name for a new connection that the account has not used: the preset's, or that and a number. */
export function freeName(wanted: string, taken: string[]): string {
  if (!taken.includes(wanted)) return wanted
  let n = 2
  while (taken.includes(`${wanted}-${n}`)) n += 1
  return `${wanted}-${n}`
}

/** What an account's integrations come to, in a few words. `undefined` while none is listed yet. */
export function accountIntegrationsLine(
  account: string,
  agents: string[],
  lists: Record<string, { items: Integration[] }>,
): { text: string; warn: boolean } | undefined {
  const known = agents.flatMap((agent) => lists[integrationsKey(agent, account)] ?? [])
  if (known.length === 0 && agents.length > 0) return undefined
  const own = known.flatMap((list) => list.items).filter((item) => item.scope === 'account')
  const stuck = own.filter(needsAttention)
  if (stuck.length === 1) {
    const signIn = stuck[0]?.status === 'needs_login'
    return { text: signIn ? '1 needs sign-in' : "1 couldn't start", warn: true }
  }
  if (stuck.length > 1) return { text: `${stuck.length} need attention`, warn: true }
  const count = own.length
  return {
    text: count === 0 ? 'No integrations' : count === 1 ? '1 integration' : `${count} integrations`,
    warn: false,
  }
}
