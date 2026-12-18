import { useEffect, useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'

//Packages
import { isRequirementBusy, useTransport } from '@soromi/client'

//Store
import { useAppStore } from '@/stores/app-store'

/** How often one that is going on is asked after. */
const BUSY_CHECK_MS = 4000

/**
 * What integrations need on this computer: how it stands, asked for while it is shown and again
 * when the window comes back (something may have been installed elsewhere meanwhile), and what is
 * asked of it.
 */
export function useRequirements(ids: string[]) {
  const transport = useTransport()
  const { requirements, steps } = useAppStore(
    useShallow((s) => ({ requirements: s.requirements, steps: s.requirementSteps })),
  )
  // By what they are rather than the array, which is made anew each time.
  const which = useMemo(() => JSON.stringify(ids), [ids])

  const busy = ids.some((id) => isRequirementBusy(steps[id]))
  useEffect(() => {
    const asked = JSON.parse(which) as string[]
    if (asked.length === 0) return
    const check = () => transport.send({ type: 'check-requirements', ids: asked })
    check()
    window.addEventListener('focus', check)
    return () => window.removeEventListener('focus', check)
  }, [transport, which])

  // While something goes on it is told of as it goes, but not to a window that has reconnected
  // since: that one asks.
  useEffect(() => {
    if (!busy) return
    const timer = setInterval(
      () => transport.send({ type: 'check-requirements', ids: JSON.parse(which) as string[] }),
      BUSY_CHECK_MS,
    )
    return () => clearInterval(timer)
  }, [transport, which, busy])

  return {
    requirements,
    steps,
    install: (id: string, way: string) => {
      useAppStore.getState().setRequirementStep(id, { state: 'running', action: 'install' })
      transport.send({ type: 'install-requirement', id, way })
    },
    signIn: (id: string) => {
      useAppStore.getState().setRequirementStep(id, { state: 'running', action: 'sign-in' })
      transport.send({ type: 'sign-in-requirement', id })
    },
    cancel: (id: string) => transport.send({ type: 'cancel-requirement', id }),
  }
}
