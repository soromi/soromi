import { useEffect } from 'react'

//Constants
import { BROWSER } from '../constants/browser'

//Services
import { LinkService } from '@/services/link'

//State
import { useDaemonLocalPorts } from '@/states/daemon/daemon.state.hook'

/**
 * The ports something on the computer listens on, for as long as they are on screen: servers start
 * and stop, so they are looked at again every few seconds, and when the link comes back.
 */
export const useLocalPorts = () => {
  const ports = useDaemonLocalPorts()

  useEffect(() => {
    const ask = () => LinkService.send({ type: 'list-ports' })
    ask()
    const timer = setInterval(ask, BROWSER.portsEveryMs)
    const off = LinkService.onOpen(ask)

    return () => {
      clearInterval(timer)
      off()
    }
  }, [])

  return ports
}
