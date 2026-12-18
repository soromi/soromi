import { integrationsKey } from '@soromi/core'

//State
import { create } from '../create'

//Helpers
import { withUsage } from './accounts.state.helpers'

//Type
import type { AccountsType } from './accounts.state.type'

/**
 * What the phone has looked at of the computer's accounts: the integrations each agent has under
 * each, and how much of their plans their logins have used. The daemon's answers, kept so coming
 * back shows them at once.
 */
export const AccountsStore = create<AccountsType>()((set) => ({
  integrations: { lists: {} },
  usage: { logins: [], readings: 0 },
  actions: {
    setIntegrations: (login, list) =>
      set((state) => ({
        integrations: {
          lists: {
            ...state.integrations.lists,
            [integrationsKey(login.agent, login.account)]: list,
          },
        },
      })),
    setUsage: (usage, all) =>
      set((state) => ({
        usage: {
          logins: withUsage(state.usage.logins, usage, all),
          readings: state.usage.readings + 1,
        },
      })),
  },
}))
