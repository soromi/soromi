import { BLANK_PAGE } from '@soromi/core'
import { useCallback, useMemo, useState } from 'react'

//Services
import { LinkService } from '@/services/link'

//State
import {
  useDaemonBrowserFailure,
  useDaemonWorkspaceBrowserTabs,
} from '@/states/daemon/daemon.state.hook'
import { getTabAfter, newBrowserTabId } from '@/states/workspace/workspace.state.helpers'
import {
  useWorkspaceActions,
  useWorkspaceActiveBrowserTab,
} from '@/states/workspace/workspace.state.hook'

//Type
import type { BrowserTab } from '@soromi/protocol'

/** No tabs, the same array every time. */
const NONE: BrowserTab[] = []

/**
 * A workspace's Browser tabs. The daemon keeps the list, the same on every device, so one opened or
 * closed on the desktop is here too, and the reverse. Which one is on screen is this phone's own.
 * A new one starts as the choice of what to open, and is only a tab once there is something to open
 * in it; one the desktop left empty offers the same choice.
 */
export const useBrowserTabs = (workspace: string) => {
  const actions = useWorkspaceActions()
  const list = useDaemonWorkspaceBrowserTabs(workspace)
  const selected = useWorkspaceActiveBrowserTab(workspace)
  const failure = useDaemonBrowserFailure(selected ?? '')
  const [choosing, setChoosing] = useState(false)
  const [opening, setOpening] = useState<string | null>(null)

  const tabs = list ?? NONE
  const active = useMemo(() => tabs.find((tab) => tab.id === selected) ?? tabs[0], [tabs, selected])
  // One just asked for is not on the daemon's list yet, or was refused: not one of the others' turn.
  const unlisted = opening === selected && !tabs.some((tab) => tab.id === selected)
  const blank = active?.url === BLANK_PAGE
  const starting = choosing || !active || unlisted || blank

  const shown = active?.id
  const fillBlank = blank && !choosing && !unlisted
  const handleOpen = useCallback(
    (url: string) => {
      setChoosing(false)
      if (fillBlank && shown) {
        LinkService.send({ type: 'browser-navigate', tab: shown, url })
        return
      }
      const tab = newBrowserTabId()
      setOpening(tab)
      actions.selectBrowserTab(workspace, tab)
      LinkService.send({ type: 'browser-open', workspace, tab, url })
    },
    [actions, workspace, fillBlank, shown],
  )

  const handleNew = useCallback(() => setChoosing((now) => !now), [])

  const handleSelect = useCallback(
    (id: string) => {
      setChoosing(false)
      actions.selectBrowserTab(workspace, id)
    },
    [actions, workspace],
  )

  // Closed for every device. The one beside it takes its place on screen here.
  const handleClose = useCallback(
    (id: string) => {
      const next = id === shown ? getTabAfter(tabs, id) : undefined
      if (next) actions.selectBrowserTab(workspace, next)
      LinkService.send({ type: 'browser-close', tab: id })
    },
    [actions, workspace, tabs, shown],
  )

  return {
    tabs,
    active,
    starting,
    failure,
    handleOpen,
    handleNew,
    handleSelect,
    handleClose,
  }
}
