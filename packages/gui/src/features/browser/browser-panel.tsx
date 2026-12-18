import { useShallow } from 'zustand/react/shallow'

//Packages
import { BLANK_PAGE, browserTabLabel, useClientStore, useTransport } from '@soromi/client'
import { cn } from '@soromi/ui'

//Store
import { useAppStore } from '@/stores/app-store'

//Components
import { BrowserStart } from './browser-start'
import { BrowserView } from './browser-view'

//Icons
import CloseSvg from '@/assets/icons/close.svg?react'
import PlusSvg from '@/assets/icons/plus.svg?react'

//Types
import type { BrowserTab } from '@soromi/protocol'

/**
 * The Browser tab in the Explorer: pages as sub-tabs, as the Terminal tab has its shells. The daemon
 * keeps the list (`workspace.browser_tabs`), so one opened or closed here is opened or closed on the
 * phone too; each shows the page its own way, this window in a real view of its own and the phone as
 * a stream, and each goes where it is told independently. Every tab of every workspace stays
 * mounted, hidden, so going elsewhere and coming back finds the page as it was left.
 */
export function BrowserPanel() {
  const transport = useTransport()
  const { active, activeTab, select } = useAppStore(
    useShallow((s) => ({
      active: s.active,
      activeTab: s.active ? s.activeBrowserTab[s.active] : undefined,
      select: s.selectBrowserTab,
    })),
  )
  // The panel stays mounted behind the other tabs and a closed Explorer, so it says when it is
  // the one showing: what it does on a timer is for someone looking at it.
  const showing = useAppStore((s) => s.explorerOpen && s.sidebarMode === 'browser')
  const workspaces = useClientStore((c) => c.workspaces)
  const tabs = workspaces.find((w) => w.name === active)?.browser_tabs ?? EMPTY
  const shown = tabs.find((tab) => tab.id === activeTab) ?? tabs[0]

  if (!active) {
    return (
      <div className="px-3 py-3 text-[var(--soromi-text-faint)]">
        Open a workspace to use the browser.
      </div>
    )
  }

  const open = (url: string) => {
    const tab = `browser:${crypto.randomUUID()}`
    // In front from the start: it shows as soon as the daemon lists it.
    select(active, tab)
    transport.send({ type: 'browser-open', workspace: active, tab, url })
  }
  const close = (id: string) => {
    // Closing the one in front brings its right neighbour forward, else its left.
    if (id === shown?.id) {
      const index = tabs.findIndex((tab) => tab.id === id)
      const neighbour = tabs[index + 1] ?? tabs[index - 1]
      if (neighbour) select(active, neighbour.id)
    }
    transport.send({ type: 'browser-close', tab: id })
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col pt-2">
      <div className="flex flex-none items-center gap-1 overflow-x-auto px-1.5 pb-1.5">
        {tabs.map((tab) => (
          <div
            key={tab.id}
            className={cn(
              'group flex max-w-[180px] flex-none items-center gap-1 rounded-md pr-1 pl-2 text-[12px] hover:bg-[var(--soromi-bg-hover)]',
              tab.id === shown?.id
                ? 'bg-[var(--soromi-bg-hover)] text-[var(--soromi-text)]'
                : 'text-[var(--soromi-text-faint)]',
            )}
          >
            <button
              type="button"
              title={tab.url}
              onClick={() => select(active, tab.id)}
              className="min-w-0 cursor-pointer appearance-none truncate border-none bg-transparent py-1 text-inherit"
            >
              {browserTabLabel(tab)}
            </button>
            <button
              type="button"
              title="Close tab"
              onClick={() => close(tab.id)}
              className="flex h-[14px] w-[14px] flex-none cursor-pointer items-center justify-center rounded-[4px] border-none bg-transparent text-[var(--soromi-text-faint)] opacity-0 hover:bg-[var(--soromi-bg-tab)] hover:text-[var(--soromi-text)] group-hover:opacity-100"
            >
              <CloseSvg width={10} height={10} />
            </button>
          </div>
        ))}
        <button
          type="button"
          title="New tab"
          onClick={() => open(BLANK_PAGE)}
          className="flex h-[24px] flex-none cursor-pointer appearance-none items-center gap-1 rounded-md border-none bg-transparent px-1.5 text-[12px] text-[var(--soromi-text-faint)] hover:bg-[var(--soromi-bg-hover)] hover:text-[var(--soromi-text-dim)]"
        >
          <PlusSvg width={12} height={12} />
          New
        </button>
      </div>

      <div className="relative flex min-h-0 flex-1 flex-col">
        {tabs.length === 0 && <BrowserStart onOpen={open} active={showing} />}
        {workspaces.flatMap((workspace) =>
          (workspace.browser_tabs ?? EMPTY).map((tab) => (
            <BrowserView
              key={tab.id}
              tab={tab}
              visible={workspace.name === active && tab.id === shown?.id}
            />
          )),
        )}
      </div>
    </div>
  )
}

/** No tabs, the same array every time so a render does not see a new list. */
const EMPTY: BrowserTab[] = []
