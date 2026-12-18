import { useCallback, useEffect, useRef } from 'react'

//Services
import { LinkService } from '@/services/link'

//Type
import type { ClientMessage } from '@soromi/protocol'

/**
 * Sends something the computer opens a session for, and hands that session on once it has: the
 * computer says which to the device that asked, and to it alone.
 */
export const useOpened = (workspace: string, onOpened: (session: string) => void) => {
  const waiting = useRef(false)

  useEffect(
    () =>
      LinkService.onMessage((message) => {
        if (!waiting.current || message.type !== 'session-opened') return
        if (message.workspace !== workspace) return
        waiting.current = false
        onOpened(message.session.id)
      }),
    [workspace, onOpened],
  )

  return useCallback((message: ClientMessage) => {
    waiting.current = true
    LinkService.send(message)
  }, [])
}
