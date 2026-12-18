import { USAGE_REFRESH_MS } from '@soromi/core'
import { useCallback, useEffect, useMemo, useState } from 'react'

//Services
import { LinkService } from '@/services/link'

//State
import { useAccountsReadings, useAccountsUsage } from '@/states/accounts/accounts.state.hook'
import { useLinkOnline } from '@/states/link/link.state.hook'

//Type
import type { Login } from '@soromi/core'

/**
 * The plan usage of these logins, or of every login there is when `all`. It is asked for when it
 * is shown, again every quarter of an hour (how long the computer keeps a reading) and whenever
 * the link comes back. `refresh` has the computer read it afresh, skipping what it kept;
 * `refreshing` holds until a reading arrives. `loaded` says whether any has.
 */
export const useLoginUsage = (logins: Login[], all = false) => {
  const usage = useAccountsUsage()
  const readings = useAccountsReadings()
  const online = useLinkOnline()
  // How many readings there were when a refresh was asked for; `null` with none asked.
  const [before, setBefore] = useState<number | null>(null)
  const which = useMemo(
    () =>
      JSON.stringify(all ? [] : logins.map((login) => ({ id: login.account, agent: login.agent }))),
    [logins, all],
  )
  // Nothing to ask about: an empty list would be every login's.
  const idle = !all && logins.length === 0

  const ask = useCallback(
    (force: boolean) => {
      if (idle) return
      LinkService.send({ type: 'request-login-usage', logins: JSON.parse(which), force })
    },
    [which, idle],
  )

  useEffect(() => {
    const read = () => ask(false)
    read()
    const timer = setInterval(read, USAGE_REFRESH_MS)
    const offOpen = LinkService.onOpen(read)

    return () => {
      clearInterval(timer)
      offOpen()
    }
  }, [ask])

  const refresh = useCallback(() => {
    // Without a link it would wait for one; the reading there is stays.
    if (!online || idle) return
    setBefore(readings)
    ask(true)
  }, [online, idle, readings, ask])

  return { usage, loaded: readings > 0, refreshing: before === readings, refresh }
}
