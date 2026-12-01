import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'

//Constants
import { BROWSER } from '../constants/browser'

//Helpers
import { toViewport } from '../helpers'

//Services
import { LinkService } from '@/services/link'

//State
import { DaemonStore } from '@/states/daemon/daemon.state'

//Type
import type { PageStreamHandle, PageStreamSize, PageStreamTouch } from '@/components'

/**
 * A Browser tab's page as a live stream. Watching starts once the room for it is known, so the page
 * is laid out for this screen from the start, and is asked for again each time the link comes back
 * or the room changes. It stops with the screen and while the app is out of sight, where a stream
 * would go nowhere; the page stays up on the computer for a while, to come back to.
 *
 * Each frame goes straight to the stream, past the stores: a picture a few times a second has
 * nothing to do with anything else on screen, and drawn, it says so, for the next to be sent.
 */
export const useBrowserStream = (tab: string) => {
  const stream = useRef<PageStreamHandle | null>(null)
  const room = useRef<PageStreamSize | null>(null)
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [showing, setShowing] = useState(false)

  const watch = useCallback(() => {
    if (room.current) {
      LinkService.send({ type: 'browser-watch', tab, ...toViewport(room.current) })
    }
  }, [tab])

  useEffect(
    () =>
      LinkService.onMessage((message) => {
        if (message.type === 'browser-frame' && message.tab === tab) {
          stream.current?.draw(message.seq, message.data, message.width, message.height)
        }
      }),
    [tab],
  )

  useEffect(() => LinkService.onOpen(watch), [watch])

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') watch()
      else LinkService.send({ type: 'browser-unwatch', tab })
    })

    return () => subscription.remove()
  }, [tab, watch])

  useEffect(
    () => () => {
      if (settle.current) clearTimeout(settle.current)
      LinkService.send({ type: 'browser-unwatch', tab })
    },
    [tab],
  )

  const handleSize = useCallback(
    (size: PageStreamSize) => {
      const first = !room.current
      room.current = size
      if (settle.current) clearTimeout(settle.current)
      if (first) watch()
      else settle.current = setTimeout(watch, BROWSER.settleMs)
    },
    [watch],
  )

  const handleRetry = useCallback(() => {
    DaemonStore.getState().clearBrowserFailure(tab)
    watch()
  }, [tab, watch])

  const handleDrawn = useCallback(
    (seq: number) => {
      setShowing(true)
      LinkService.send({ type: 'browser-frame-ack', tab, seq })
    },
    [tab],
  )

  const handleTouch = useCallback(
    (input: PageStreamTouch) => LinkService.send({ type: 'browser-input', tab, input }),
    [tab],
  )

  return { stream, showing, handleSize, handleDrawn, handleTouch, handleRetry }
}
