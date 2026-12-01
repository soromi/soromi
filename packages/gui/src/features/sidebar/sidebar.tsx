import { useRef } from 'react'
import { useShallow } from 'zustand/react/shallow'

//Store
import { useAppStore } from '@/stores/app-store'

//Components
import { Rail } from './rail'
import { endDrag, useMinuteClock, useModifierHeld } from './shared'
import { TitleBar } from './title-bar'
import { WorkspacePane } from './workspace-pane'

/**
 * The left sidebar: the title band (the app menu), then a rail of workspace tiles ("new
 * workspace" below them) beside the active workspace's pane (what needs you anywhere, then its
 * sessions by day). Files/Skills live in the separate right-hand Explorer panel. The width (right
 * edge) is draggable and persisted.
 */
export function Sidebar() {
  const { sidebarWidth, setSidebarWidth } = useAppStore(
    useShallow((s) => ({ sidebarWidth: s.sidebarWidth, setSidebarWidth: s.setSidebarWidth })),
  )
  const asideRef = useRef<HTMLElement>(null)
  const modHeld = useModifierHeld()
  const now = useMinuteClock()

  // Drag the right edge to resize the sidebar width.
  const startResizeWidth = (event: React.PointerEvent) => {
    event.preventDefault()
    const left = asideRef.current?.getBoundingClientRect().left ?? 0
    const onMove = (move: PointerEvent) => setSidebarWidth(move.clientX - left)
    endDrag(onMove, 'col-resize')
  }

  return (
    <aside
      ref={asideRef}
      className="relative flex flex-shrink-0 flex-col overflow-hidden bg-[var(--soromi-bg-shell)] text-[13px] text-[var(--soromi-text-dim)]"
      style={{ width: sidebarWidth }}
    >
      <TitleBar />
      <div className="flex min-h-0 flex-1">
        <Rail modHeld={modHeld} />
        <WorkspacePane now={now} />
      </div>

      {/* Drag handle on the right edge: the sidebar's border shows the divider; this turns it accent
          full-height on hover/drag. */}
      <div
        className="absolute inset-y-0 right-[-3px] z-[var(--z-sidebar-resize)] w-[7px] cursor-col-resize after:absolute after:inset-y-0 after:right-[3px] after:w-px after:bg-transparent after:transition-colors after:content-[''] hover:after:bg-[var(--soromi-accent)] active:after:bg-[var(--soromi-accent)]"
        onPointerDown={startResizeWidth}
        title="Drag to resize"
      />
    </aside>
  )
}
