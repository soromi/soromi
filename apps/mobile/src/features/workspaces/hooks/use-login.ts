import { DEFAULT_ACCOUNT, accountLogin, loginKey } from '@soromi/core'
import { useEffect, useMemo } from 'react'

//Services
import { LinkService } from '@/services/link'

//State
import {
  useDaemonAccounts,
  useDaemonSignIn,
  useDaemonSignedIn,
} from '@/states/daemon/daemon.state.hook'

/**
 * An account's login for an agent: the folder the account keeps it in (empty for the computer
 * user's own, which each agent keeps itself), whether it is signed in, and how a sign-in of it is going.
 * Checked when the row showing it appears, and again when the link comes back.
 */
export const useLogin = (agent: string, account: string) => {
  const accounts = useDaemonAccounts()
  const configDir = useMemo(
    () => accountLogin(accounts ?? [], account, agent) ?? (account === DEFAULT_ACCOUNT ? '' : null),
    [accounts, account, agent],
  )
  const key = configDir !== null ? loginKey(agent, configDir) : null
  const signedIn = useDaemonSignedIn(key)
  const step = useDaemonSignIn(key)

  useEffect(() => {
    if (configDir === null) return
    const ask = () => LinkService.send({ type: 'check-provider', provider: agent, configDir })
    ask()

    return LinkService.onOpen(ask)
  }, [agent, configDir])

  return { configDir, signedIn, step }
}
