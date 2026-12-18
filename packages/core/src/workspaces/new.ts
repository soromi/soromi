//Utils
import { loginKey } from '../accounts/sign-in'
import { WORKSPACE_COLORS } from './color'
import { DEFAULT_ACCOUNT, SETUP_AGENTS, accountChoices } from './setup'

//Types
import type { AccountProfile, AgentAccount, WorkspaceSummary } from '@soromi/protocol'

/** Which agents a new workspace has on, and the account each runs under, as far as they were set. */
export type NewAgents = Record<string, { on?: boolean; account?: string }>

/** An agent as a new workspace's form shows it. */
export interface NewAgentRow {
  agent: string
  /** The accounts it can run under. */
  accounts: string[]
  /** The one it would; none when it cannot run. */
  account: string | undefined
  on: boolean
}

/** Every login whose state such a form needs: each agent's own, then each profile's. */
export function loginsToCheck(profiles: AccountProfile[]): { agent: string; configDir: string }[] {
  return [
    ...SETUP_AGENTS.map((agent) => ({ agent, configDir: '' })),
    ...profiles.flatMap((profile) =>
      Object.entries(profile.providers).map(([agent, config]) => ({
        agent,
        configDir: config?.configDir ?? '',
      })),
    ),
  ]
}

/** Whether an account's login for an agent is signed in, as far as that was checked. */
export function isSignedIn(
  profiles: AccountProfile[],
  status: Record<string, boolean>,
  agent: string,
  account: string,
): boolean | undefined {
  const profile = profiles.find((one) => one.name === account)
  return status[loginKey(agent, profile?.providers[agent]?.configDir ?? '')]
}

/**
 * The agents a new workspace can run, with the account each would run under. The computer user's
 * own login is one only where they are signed in to the agent. Until any is turned on or off, the
 * first that can run is on.
 */
export function newAgentRows(
  profiles: AccountProfile[],
  status: Record<string, boolean>,
  agents: NewAgents,
): NewAgentRow[] {
  const rows = SETUP_AGENTS.map((agent) => {
    const accounts = accountChoices(profiles, agent).filter(
      (account) =>
        account !== DEFAULT_ACCOUNT || isSignedIn(profiles, status, agent, account) !== false,
    )
    const set = agents[agent] ?? {}
    const account = set.account && accounts.includes(set.account) ? set.account : accounts[0]
    return { agent, accounts, account, wanted: set.on }
  })
  const touched = rows.some((row) => row.wanted !== undefined)
  const first = rows.find((row) => row.account !== undefined)?.agent
  return rows.map(({ wanted, ...row }) => ({
    ...row,
    on: row.account !== undefined && (touched ? wanted === true : row.agent === first),
  }))
}

/** The agents with one changed: what was on without being set stays on when another is. */
export function withNewAgent(
  rows: NewAgentRow[],
  agents: NewAgents,
  agent: string,
  change: { on?: boolean; account?: string },
): NewAgents {
  const kept = Object.fromEntries(
    rows.map((row) => [row.agent, { on: row.on, account: row.account }]),
  )
  return { ...kept, ...agents, [agent]: { ...kept[agent], ...agents[agent], ...change } }
}

/** The accounts the agents that are on run under, the first agent's first. */
export function newAgentAccounts(rows: NewAgentRow[]): AgentAccount[] {
  return rows.flatMap(({ agent, account, on }) =>
    on && account !== undefined ? [{ agent, id: account }] : [],
  )
}

/** What a new workspace still lacks, in a few words; `null` when it can be made. */
export function newWorkspaceLacks(
  form: { name: string; folders: string[]; accounts: AgentAccount[] },
  workspaces: Pick<WorkspaceSummary, 'name'>[],
): string | null {
  const title = form.name.trim()
  if (!title) return 'Add a name'
  if (workspaces.some((workspace) => workspace.name === title)) {
    return 'There is a workspace called that'
  }
  if (form.folders.length === 0) return 'Add a folder'
  if (form.accounts.length === 0) return 'Turn on an agent'
  return null
}

/** A color no workspace has yet, or the first of them all. */
export function freeColor(workspaces: Pick<WorkspaceSummary, 'color'>[]): string {
  const free = WORKSPACE_COLORS.find(
    ({ hex }) => !workspaces.some((workspace) => workspace.color === hex),
  )
  return (free ?? WORKSPACE_COLORS[0])?.hex ?? '#3ecf8e'
}
