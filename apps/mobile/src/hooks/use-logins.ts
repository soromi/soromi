import { loginsToCheck } from '@soromi/core'
import { useEffect, useMemo } from 'react'

//Services
import { LinkService } from '@/services/link'

//State
import { useDaemonProviderStatus } from '@/states/daemon/daemon.state.hook'

//Type
import type { AccountProfile } from '@soromi/protocol'

/**
 * Which logins are signed in (by `loginKey`): each agent's own and every account's, checked while
 * they are shown and again when the link comes back.
 */
export const useLogins = (profiles: AccountProfile[]) => {
  const status = useDaemonProviderStatus()
  // By what they are rather than the array, which is new whenever the accounts are told again.
  const which = useMemo(() => JSON.stringify(loginsToCheck(profiles)), [profiles])

  useEffect(() => {
    const ask = () => {
      for (const { agent, configDir } of JSON.parse(which) as ReturnType<typeof loginsToCheck>) {
        LinkService.send({ type: 'check-provider', provider: agent, configDir })
      }
    }
    ask()

    return LinkService.onOpen(ask)
  }, [which])

  return status
}
