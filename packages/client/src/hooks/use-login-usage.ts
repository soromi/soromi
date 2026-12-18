import { type Login, USAGE_REFRESH_MS, sameLogin } from '@soromi/core'
import { useEffect, useState } from 'react'

//Transport
import { useTransport } from '../transport/transport-context'

//Types
import type { LoginUsage } from '@soromi/protocol'

/**
 * The plan usage of the logins asked for, or of every login there is when `all`: from the daemon's
 * cache at first, and again as it expires. `refresh()` reads it anew. What was told of other logins
 * before is kept, so going back and forth shows no gap.
 */
export function useLoginUsage(
  logins: Login[],
  all: boolean,
): { usage: LoginUsage[]; loading: boolean; refresh: () => void } {
  const transport = useTransport()
  const [usage, setUsage] = useState<LoginUsage[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(
    () =>
      transport.onMessage((message) => {
        if (message.type !== 'login-usage') return
        setLoading(false)
        setUsage((known) =>
          message.all
            ? message.logins
            : [
                ...known.filter((one) => !message.logins.some((told) => sameLogin(told, one))),
                ...message.logins,
              ],
        )
      }),
    [transport],
  )

  const asked = JSON.stringify(
    all ? [] : logins.map(({ account, agent }) => ({ id: account, agent })),
  )
  const idle = !all && logins.length === 0
  const ask = (force: boolean) => {
    if (idle) return
    setLoading(true)
    transport.send({ type: 'request-login-usage', logins: JSON.parse(asked), force })
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: `ask` is what these make it.
  useEffect(() => {
    ask(false)
    const timer = setInterval(() => ask(false), USAGE_REFRESH_MS)
    return () => clearInterval(timer)
  }, [transport, asked, idle])

  return { usage, loading, refresh: () => ask(true) }
}
