import { lazy, Suspense, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'

//Packages
import { useClientStore } from '@soromi/client'
import { cn } from '@soromi/ui'

//Store
import { useAppStore } from '@/stores/app-store'

//Components
import { BrowserPanel } from '@/features/browser/browser-panel'
import { FileTree } from '@/features/files/file-tree'
import { GitPanel } from '@/features/git/git-panel'
import { usePullRequestsPoll } from '@/features/review/use-pull-requests'
import { SkillList } from '@/features/skills/skill-list'
import { TerminalPanel } from '@/features/terminal/terminal-panel'

import { ExplorerTabs } from './explorer-tabs'

// The Code review tab is large and not everyone's: fetched the first time it is shown.
const ReviewPanel = lazy(() =>
  import('@/features/review/review-panel').then((m) => ({ default: m.ReviewPanel })),
)

/**
 * The right-hand Explorer panel: the files tree, the skills list, the git changes, the terminals or
 * the Browser tab's pages, one at a time, picked from the icons in its header. Closable (× in its header) and resizable from
 * its left edge; the width and open state are persisted. While it is closed the same icons sit in
 * the session's header, where each opens it on that view (see `TerminalDeck`).
 */
export function Explorer() {
  const {
    active,
    sidebarMode,
    explorerOpen,
    explorerWidth,
    browserWidth,
    setSidebarMode,
    setExplorerWidth,
    setBrowserWidth,
    setExplorerOpen,
  } = useAppStore(
    useShallow((s) => ({
      active: s.active,
      sidebarMode: s.sidebarMode,
      explorerOpen: s.explorerOpen,
      explorerWidth: s.explorerWidth,
      browserWidth: s.browserWidth,
      setSidebarMode: s.setSidebarMode,
      setExplorerWidth: s.setExplorerWidth,
      setBrowserWidth: s.setBrowserWidth,
      setExplorerOpen: s.setExplorerOpen,
    })),
  )
  const browserOn = useClientStore((s) => s.browser?.enabled ?? false)
  const width = sidebarMode === 'browser' ? browserWidth : explorerWidth
  // The Code review tab's dot and count are kept right even while the tab is not shown.
  usePullRequestsPoll()
  const asideRef = useRef<HTMLElement>(null)
  // While dragging the resize edge, the width follows the cursor every frame — the open/close width
  // transition must be off then, or the panel edge would lag behind the pointer.
  const [resizing, setResizing] = useState(false)

  // Drag the left edge to resize; width grows as the pointer moves toward the window's left.
  const startResize = (event: React.PointerEvent) => {
    event.preventDefault()
    setResizing(true)
    const right = asideRef.current?.getBoundingClientRect().right ?? 0
    const setWidth = sidebarMode === 'browser' ? setBrowserWidth : setExplorerWidth
    const onMove = (move: PointerEvent) => setWidth(right - move.clientX)
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
      setResizing(false)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
  }

  return (
    <aside
      ref={asideRef}
      className={cn(
        'relative flex flex-shrink-0 flex-col overflow-hidden text-[13px] text-[var(--soromi-text-dim)]',
        // A column inside the shared content panel, with a thin divider line to the terminal.
        // Collapsed to width 0 when closed; the width animates so opening/closing pushes the content.
        explorerOpen && 'border-[var(--soromi-border-subtle)] border-l',
        !resizing && 'transition-[width] duration-300 ease-out',
      )}
      style={{ width: explorerOpen ? width : 0 }}
    >
      {/* Drag handle on the left edge: a thin line that turns accent on hover/drag. */}
      {explorerOpen && (
        <div
          className="absolute inset-y-0 left-[-3px] z-[var(--z-sidebar-resize)] w-[7px] cursor-col-resize after:absolute after:inset-y-0 after:left-[3px] after:w-px after:bg-transparent after:transition-colors after:content-[''] hover:after:bg-[var(--soromi-accent)] active:after:bg-[var(--soromi-accent)]"
          onPointerDown={startResize}
          title="Drag to resize"
        />
      )}

      {/* Fixed-width content, so the panel's contents don't reflow while the width animates; the
          `aside`'s `overflow-hidden` clips it as it opens/closes. */}
      <div className="flex h-full flex-col" style={{ width }}>
        <div
          data-drag-region
          className="box-border flex h-[40px] flex-none items-center justify-between border-[var(--soromi-border-subtle)] border-b pr-[13px] pl-[9px]"
        >
          <ExplorerTabs active={sidebarMode} onSelect={setSidebarMode} />
          <button
            type="button"
            title="Close"
            onClick={() => setExplorerOpen(false)}
            className="flex h-[24px] w-[24px] cursor-pointer appearance-none items-center justify-center rounded-[7px] border-none bg-transparent text-[var(--soromi-text-faint)] hover:bg-[var(--soromi-bg-hover)] hover:text-[var(--soromi-text-dim)]"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        <div className="relative flex min-h-0 flex-1 flex-col">
          {/* Always there while the Browser tab is on, and only hidden: a page closed by looking at
              the files would lose its place. Hidden by visibility, which a page keeps drawing
              through, unlike `display: none`. */}
          {browserOn && (
            <div
              className={cn(
                'absolute inset-0 flex flex-col',
                sidebarMode !== 'browser' && 'pointer-events-none invisible',
                // A page takes the pointer for itself, which would stop the drag at its edge.
                resizing && '[&_iframe]:pointer-events-none [&_webview]:pointer-events-none',
              )}
            >
              <BrowserPanel />
            </div>
          )}
          {/* The Terminal tab manages its own scrolling (parked xterm panes), so it isn't wrapped
              in the shared overflow container the other tabs use. */}
          {sidebarMode === 'browser' ? (
            !browserOn && (
              <div className="px-3 py-3 text-[12.5px] text-[var(--soromi-text-faint)]">
                The Browser tab is off. Turn it on in Settings, under Browser.
              </div>
            )
          ) : sidebarMode === 'terminal' ? (
            // A flex column so the terminal panes get a real height (the xterm surface fills flex:1).
            <div className="flex min-h-0 flex-1 flex-col px-1 pt-2 pb-2">
              {active && <TerminalPanel />}
            </div>
          ) : sidebarMode === 'review' ? (
            // Its list scrolls under its own header rows.
            <div className="flex min-h-0 flex-1 flex-col">
              <Suspense fallback={null}>
                <ReviewPanel />
              </Suspense>
            </div>
          ) : (
            <div className="min-h-0 flex-1 overflow-auto px-2 pt-2 pb-3">
              {active &&
                (sidebarMode === 'files' ? (
                  <FileTree />
                ) : sidebarMode === 'skills' ? (
                  <SkillList />
                ) : (
                  <GitPanel />
                ))}
            </div>
          )}
        </div>
      </div>
    </aside>
  )
}
