//State
import { AccountsStore } from './accounts.state'

/**
 * @description Each agent's integrations for each account, by `integrationsKey`, as last listed
 */
export const useAccountsIntegrations = () => AccountsStore((state) => state.integrations.lists)

/**
 * @description The plan usage of every login asked about, as last read
 */
export const useAccountsUsage = () => AccountsStore((state) => state.usage.logins)

/**
 * @description How many readings of usage have arrived
 */
export const useAccountsReadings = () => AccountsStore((state) => state.usage.readings)
