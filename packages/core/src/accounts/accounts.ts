//Utils
import { workspaceLogins } from '../usage/usage'
import { DEFAULT_ACCOUNT, SETUP_AGENTS } from '../workspaces/setup'
import { loginKey } from './sign-in'

//Types
import type { AccountProfile, WorkspaceSummary } from '@soromi/protocol'

/** One of an account's logins. `signedIn` is `undefined` until the computer has said. */
export interface AccountLogin {
  agent: string
  /** The folder it is kept in; empty for the default account's, which each agent keeps itself. */
  configDir: string
  signedIn: boolean | undefined
}

export interface AccountView {
  name: string
  /** The computer user's own logins: not a profile, so nothing of it is edited or deleted. */
  own: boolean
  logins: AccountLogin[]
}

/** The folders each agent keeps its default login in, for showing. */
const DEFAULT_DIRS: Record<string, string> = {
  claude: '~/.claude',
  codex: '~/.codex',
  grok: '~/.grok',
}

/** A login's folder as it is shown. */
export const loginFolder = (login: AccountLogin) =>
  login.configDir || DEFAULT_DIRS[login.agent] || ''

/**
 * Every account there is, the default one first. That one has the logins the computer user is
 * signed in to (`status` by `loginKey`, its folder empty); any other has those it was given.
 */
export function accountViews(
  profiles: AccountProfile[],
  status: Record<string, boolean>,
): AccountView[] {
  const own: AccountView = {
    name: DEFAULT_ACCOUNT,
    own: true,
    logins: SETUP_AGENTS.filter((agent) => status[loginKey(agent, '')]).map((agent) => ({
      agent,
      configDir: '',
      signedIn: true,
    })),
  }
  const others = profiles
    .filter((profile) => profile.name !== DEFAULT_ACCOUNT)
    .map((profile) => ({
      name: profile.name,
      own: false,
      logins: agentsOf(profile).map((agent) => {
        const configDir = profile.providers[agent]?.configDir ?? ''
        return { agent, configDir, signedIn: status[loginKey(agent, configDir)] }
      }),
    }))
  return [own, ...others]
}

/** A profile's agents, in the order agents are offered. */
function agentsOf(profile: AccountProfile): string[] {
  const order = (agent: string) => {
    const at = (SETUP_AGENTS as readonly string[]).indexOf(agent)
    return at < 0 ? SETUP_AGENTS.length : at
  }
  return Object.keys(profile.providers).sort((a, b) => order(a) - order(b))
}

/** An account without one of its logins; its folder stays where it is. */
export function withoutLogin(profile: AccountProfile, agent: string): AccountProfile {
  const { [agent]: _gone, ...providers } = profile.providers
  return { ...profile, providers }
}

/** Why a new account cannot have this name because another has it, whatever the case: they would
 * share a folder where the disk tells no case apart. */
export function accountNameTaken(name: string, profiles: AccountProfile[]): boolean {
  return profiles.some((profile) => profile.name.toLowerCase() === name.trim().toLowerCase())
}

/** The workspaces that run under an account (with one agent, when it is given), by name. */
export function workspacesUsing(
  workspaces: Pick<WorkspaceSummary, 'name' | 'accounts' | 'sessions'>[],
  account: string,
  agent?: string,
): string[] {
  return workspaces
    .filter((workspace) =>
      workspaceLogins(workspace).some(
        (login) => login.account === account && (!agent || login.agent === agent),
      ),
    )
    .map((workspace) => workspace.name)
}

/** Names in a sentence: "a", "a and b", "a, b and c", "a, b and 3 more". */
export function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  if (names.length <= 3) return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
  return `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`
}
