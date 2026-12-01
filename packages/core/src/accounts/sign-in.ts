//Types
import type { AccountProfile, SignInStep } from '@soromi/protocol'

/** How a login is keyed in the store (`providerStatus`, `signIns`): an agent, and the folder an
 * account keeps its login in. */
export function loginKey(provider: string, configDir: string): string {
  return `${provider}::${configDir}`
}

/** The folder an account keeps an agent's login in, if that account configures the agent. */
export function accountLogin(
  profiles: AccountProfile[],
  account: string,
  agent: string,
): string | null {
  return profiles.find((profile) => profile.name === account)?.providers[agent]?.configDir ?? null
}

/** Whether a sign-in is still going: starting, waiting on the person, or checking their code. */
export function isSigningIn(step: SignInStep | undefined): boolean {
  return step?.state === 'starting' || step?.state === 'open' || step?.state === 'checking'
}
