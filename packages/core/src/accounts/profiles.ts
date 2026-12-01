//Constants
import { DEFAULT_ACCOUNT } from '../workspaces/setup'

//Types
import type { AccountProfile } from '@soromi/protocol'

/** Where a new account keeps an agent's login: a folder of its own, under Soromi's. */
export function accountFolder(account: string, agent: string): string {
  return `~/.soromi/accounts/${account}/${agent}`
}

/**
 * Why an account cannot be called `name`, or `null` when it can. The name is the folder the
 * computer keeps the account in, so it is held to what a folder name can safely be; and the
 * default account is the computer user's own login, which no profile stands for.
 */
export function accountNameProblem(name: string): string | null {
  if (name === DEFAULT_ACCOUNT) return 'That name is the computer’s own login. Pick another.'
  if (!/^[A-Za-z0-9._-]+$/.test(name) || /^\.+$/.test(name)) {
    return 'Use letters, numbers, dots, dashes and underscores only.'
  }
  return null
}

/**
 * An account with an agent's login set: a new one, or the one already called that, keeping the
 * logins it has for its other agents.
 */
export function withLogin(
  profiles: AccountProfile[],
  name: string,
  agent: string,
  configDir: string,
): AccountProfile {
  const existing = profiles.find((profile) => profile.name === name)
  return { name, providers: { ...existing?.providers, [agent]: { configDir } } }
}
