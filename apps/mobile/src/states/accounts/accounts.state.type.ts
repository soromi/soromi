import type { Login } from '@soromi/core'
import type { LoginUsage, ServerMessage } from '@soromi/protocol'

/** What the computer said of an agent's integrations for an account. */
export type IntegrationList = Omit<
  Extract<ServerMessage, { type: 'integrations' }>,
  'type' | 'agent' | 'account'
>

export type AccountsActions = {
  setIntegrations: (login: Login, list: IntegrationList) => void
  /** Logins' usage arrived: every login's (`all`), or that of some, in place of what was known. */
  setUsage: (usage: LoginUsage[], all: boolean) => void
}

export type AccountsType = {
  integrations: {
    /** Each agent's list for each account, by `integrationsKey`. */
    lists: Record<string, IntegrationList>
  }
  usage: {
    /** The plan usage of the logins asked about, as last read. */
    logins: LoginUsage[]
    /** Goes up with each reading, so one that says the same is still known to have come. */
    readings: number
  }
  /** Grouped so the object stays reference-stable: `useAccountsActions` needs no shallow compare. */
  actions: AccountsActions
}
