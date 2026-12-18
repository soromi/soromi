import { type Login, sameLogin } from '@soromi/core'
import { useEffect, useState } from 'react'

//Transport
import { useTransport } from '../transport/transport-context'

//Types
import type { SavedModel } from '@soromi/protocol'

/** Whether a told model is a login's: an agent under an account. */
const isOf = (told: SavedModel, login: Login) =>
  sameLogin({ account: told.account, agent: told.agent }, login)

/**
 * The model each of the logins asked for starts new sessions with, as its agent keeps it (only
 * the agents that keep such a setting are told). `set()` changes one; what the daemon then says
 * replaces what was known of it, here and in every other place that asked.
 */
export function useSavedModels(logins: Login[]): {
  saved: SavedModel[]
  set: (login: Login, model: string | null) => void
} {
  const transport = useTransport()
  const [saved, setSaved] = useState<SavedModel[]>([])

  useEffect(
    () =>
      transport.onMessage((message) => {
        if (message.type !== 'saved-models') return
        setSaved((known) => [
          ...known.filter(
            (one) =>
              !message.models.some((told) =>
                isOf(told, { account: one.account, agent: one.agent }),
              ),
          ),
          ...message.models,
        ])
      }),
    [transport],
  )

  const asked = JSON.stringify(logins.map(({ account, agent }) => ({ id: account, agent })))
  useEffect(() => {
    const ask = () => {
      if (asked !== '[]' && transport.isOpen()) {
        transport.send({ type: 'list-saved-models', logins: JSON.parse(asked) })
      }
    }
    ask()
    return transport.onOpen(ask)
  }, [transport, asked])

  const set = (login: Login, model: string | null) =>
    transport.send({
      type: 'set-saved-model',
      agent: login.agent,
      account: login.account,
      ...(model ? { model } : {}),
    })

  return { saved, set }
}

/** The model a login starts with: `null` for the agent's built-in one, `undefined` while unknown. */
export function savedModelOf(saved: SavedModel[], login: Login): string | null | undefined {
  const told = saved.find((one) => isOf(one, login))
  if (!told || told.error) return undefined
  return told.model ?? null
}
