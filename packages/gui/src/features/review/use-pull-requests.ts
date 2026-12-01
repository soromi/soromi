import { useEffect } from 'react'
import { useShallow } from 'zustand/react/shallow'

//Packages
import { useTransport } from '@soromi/client'

//Store
import { useAppStore } from '@/stores/app-store'

/** How often the list is asked for again while the window has focus: the Code review tab's dot
 * and count should be right before the tab is opened. */
const REFRESH_MS = 5 * 60_000

/**
 * Keeps the active workspace's pull requests (those of the repository its Git tab shows) coming:
 * once when the workspace or the repository changes, then every few minutes while the window has
 * focus. The daemon answers from memory within a minute; `fresh` makes it ask GitHub again.
 */
export function usePullRequestsPoll() {
  const transport = useTransport()
  const { active, folder } = useAppStore(
    useShallow((s) => ({
      active: s.active,
      folder: s.active ? (s.gitFolder[s.active] ?? '') : '',
    })),
  )

  useEffect(() => {
    if (!active) return
    transport.send({ type: 'pull-requests', workspace: active, folder, fresh: false })
    const timer = setInterval(() => {
      if (document.hasFocus()) {
        transport.send({ type: 'pull-requests', workspace: active, folder, fresh: true })
      }
    }, REFRESH_MS)
    return () => clearInterval(timer)
  }, [active, folder, transport])
}
