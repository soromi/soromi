import { useCallback, useEffect, useMemo, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'

//Packages
import { integrationLogins, integrationsKey, useClientStore, useTransport } from '@soromi/client'

//Store
import { useAppStore } from '@/stores/app-store'

//Types
import type { Integration, IntegrationEdit, IntegrationSpec } from '@soromi/protocol'

/** A login an integration is, or would be, connected to. */
export interface IntegrationLogin {
  agent: string
  account: string
}

/** A change sent, told apart from the others by its request. */
interface Sent extends IntegrationLogin {
  request: string
  name: string
  signIn?: boolean
}

const newRequest = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`

/** Every account's integrations as the daemon lists them, asked for while this is shown. */
export function useIntegrationLists() {
  const transport = useTransport()
  const profiles = useClientStore((s) => s.accounts)
  const lists = useAppStore((s) => s.integrations)
  const logins = useMemo(() => integrationLogins(profiles), [profiles])

  // By what they are rather than the array, which is new whenever the accounts are told again.
  const which = JSON.stringify(logins)
  useEffect(() => {
    for (const { agent, account } of JSON.parse(which) as IntegrationLogin[]) {
      transport.send({ type: 'list-integrations', agent, account, fresh: false })
    }
  }, [transport, which])

  return { profiles, lists, logins }
}

/** Changing integrations: what is asked of the daemon, and how each change went. */
export function useIntegrations() {
  const transport = useTransport()
  const { signIns, changes } = useAppStore(
    useShallow((s) => ({ signIns: s.integrationLogins, changes: s.integrationChanges })),
  )
  // Additions not answered yet, and an edit that was sent (kept until its answer was seen).
  const [adds, setAdds] = useState<Sent[]>([])
  const [saved, setSaved] = useState<Sent | null>(null)
  const [addErrors, setAddErrors] = useState<string[]>([])

  const signIn = useCallback(
    (login: IntegrationLogin, name: string) => {
      const { agent, account } = login
      useAppStore.getState().setIntegrationLogin(agent, account, name, { state: 'waiting' })
      transport.send({ type: 'login-integration', agent, account, name })
    },
    [transport],
  )

  // One that signs in is signed in to once it was added.
  useEffect(() => {
    const answered = adds.filter((add) => changes[add.request])
    if (answered.length === 0) return
    setAdds((adds) => adds.filter((add) => !answered.includes(add)))
    for (const add of answered) {
      const error = changes[add.request]?.error
      useAppStore.getState().setIntegrationChange(add.request, null)
      if (error) {
        setAddErrors((all) => [...all, `Couldn't connect ${add.name} in ${add.account}: ${error}`])
      } else if (add.signIn) signIn(add, add.name)
    }
  }, [adds, changes, signIn])

  const sent = (login: IntegrationLogin, name: string, signIn?: boolean): string => {
    const request = newRequest()
    setAddErrors([])
    setAdds((adds) => [...adds, { ...login, request, name, signIn }])
    return request
  }
  const forgetSaved = () => {
    if (saved) useAppStore.getState().setIntegrationChange(saved.request, null)
    setSaved(null)
  }

  return {
    addErrors,
    /** An edit was sent and has not been answered. */
    saving: saved !== null && changes[saved.request] === undefined,
    saveError: saved ? changes[saved.request]?.error : undefined,
    forgetSaved,
    signIn,
    signInOf: ({ agent, account }: IntegrationLogin, name: string) =>
      signIns[`${integrationsKey(agent, account)}#${name}`],
    add: (login: IntegrationLogin, name: string, spec: IntegrationSpec, andSignIn: boolean) =>
      transport.send({
        type: 'add-integration',
        ...login,
        name,
        spec,
        request: sent(login, name, andSignIn),
      }),
    /** Brings one over from another account, its secrets with it but not its sign-in. */
    copy: (from: IntegrationLogin, to: IntegrationLogin, item: Integration) =>
      transport.send({
        type: 'copy-integrations',
        ...to,
        fromAgent: from.agent,
        fromAccount: from.account,
        names: [item.name],
        request: sent(to, item.name),
      }),
    save: (login: IntegrationLogin, item: Integration, edit: IntegrationEdit, revision: string) => {
      const request = newRequest()
      setSaved({ ...login, request, name: item.name })
      transport.send({
        type: 'edit-integration',
        ...login,
        name: item.name,
        revision,
        edit,
        request,
      })
    },
    toggle: (login: IntegrationLogin, name: string, enabled: boolean) =>
      transport.send({ type: 'set-integration-enabled', ...login, name, enabled }),
    remove: (login: IntegrationLogin, name: string) =>
      transport.send({ type: 'remove-integration', ...login, name }),
    refresh: (login: IntegrationLogin) =>
      transport.send({ type: 'list-integrations', ...login, fresh: true }),
  }
}
