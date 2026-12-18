import { useEffect, useMemo } from 'react'

//Services
import { LinkService } from '@/services/link'

//State
import { useAccountsIntegrations } from '@/states/accounts/accounts.state.hook'

//Type
import type { Login } from '@soromi/core'

/**
 * The integrations each of these logins has (by `integrationsKey`), asked for while they are shown
 * and again when the link comes back. The phone only looks: the computer tells it what there is and
 * how each stands, and none of what they are set up with.
 */
export const useIntegrations = (logins: Login[]) => {
  const lists = useAccountsIntegrations()
  // By what they are rather than the array, which is new whenever the accounts are told again.
  const which = useMemo(() => JSON.stringify(logins), [logins])

  useEffect(() => {
    const ask = () => {
      for (const { agent, account } of JSON.parse(which) as Login[]) {
        LinkService.send({ type: 'list-integrations', agent, account, fresh: false })
      }
    }
    ask()

    return LinkService.onOpen(ask)
  }, [which])

  return lists
}
