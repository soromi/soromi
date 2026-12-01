import { useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'

//Packages
import { cn } from '@soromi/ui'

//Store
import { MIN_DOCK_WIDTH, useAppStore } from '@/stores/app-store'

//Types
import type { ReactNode } from 'react'

/**
 * The right-docked content panel used by the file viewer and the git diff viewer. It opens **narrow**
 * — beside the chat, which stays interactive (the root doesn't take clicks) — and expands **wide** to
 * cover the chat (the workspaces sidebar always stays, since this is a content-scope overlay). Its
 * left edge drags to any width in between, which is remembered, as the sidebar's and the Explorer's
 * are. The header leads with the actions grouped on the left (close, then expand), then `name`, with
 * optional `extra` on the right; `subtitle` sits on a thin subline below.
 */
export function DockedPanel({
  name,
  subtitle,
  extra,
  children,
}: {
  name: string
  subtitle: string
  extra?: ReactNode
  children: ReactNode
}) {
  const { popOverlay, dockWidth, setDockWidth } = useAppStore(
    useShallow((s) => ({
      popOverlay: s.popOverlay,
      dockWidth: s.dockWidth,
      setDockWidth: s.setDockWidth,
    })),
  )
  const [wide, setWide] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  // While dragging, the width follows the pointer every frame: the open/close transition is off
  // then, or the edge would lag behind.
  const [resizing, setResizing] = useState(false)

  // Drag the left edge: the panel grows as the pointer moves toward the window's left, up to the
  // whole content area.
  const startResize = (event: React.PointerEvent) => {
    event.preventDefault()
    setResizing(true)
    const right = panelRef.current?.getBoundingClientRect().right ?? 0
    const most = rootRef.current?.getBoundingClientRect().width ?? Number.POSITIVE_INFINITY
    const onMove = (move: PointerEvent) =>
      setDockWidth(Math.min(most, Math.max(MIN_DOCK_WIDTH, right - move.clientX)))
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
    <div
      ref={rootRef}
      className="pointer-events-none absolute inset-0 z-[var(--z-overlay)] flex justify-end"
    >
      <div
        ref={panelRef}
        className={cn(
          'pointer-events-auto relative flex h-full max-w-full flex-col border-[var(--soromi-border-subtle)] border-l bg-[var(--soromi-bg-terminal)] [box-shadow:var(--soromi-shadow-dock)]',
          !resizing && 'transition-[width] duration-200 ease-out',
        )}
        style={{
          width: wide ? '100%' : (dockWidth ?? '62%'),
          minWidth: wide ? undefined : MIN_DOCK_WIDTH,
        }}
      >
        {/* Drag handle on the left edge: a thin line that turns accent on hover/drag. Not while wide,
            where there is no edge to move. */}
        {!wide && (
          <div
            className="absolute inset-y-0 left-[-3px] z-10 w-[7px] cursor-col-resize after:absolute after:inset-y-0 after:left-[3px] after:w-px after:bg-transparent after:transition-colors after:content-[''] hover:after:bg-[var(--soromi-accent)] active:after:bg-[var(--soromi-accent)]"
            onPointerDown={startResize}
            title="Drag to resize"
          />
        )}
        <div
          data-drag-region
          className="flex h-[41px] flex-none items-center gap-2 border-[var(--soromi-border-subtle)] border-b pr-2 pl-1.5"
        >
          <button
            type="button"
            onClick={popOverlay}
            title="Close"
            className="inline-flex h-[30px] w-[30px] flex-none cursor-pointer appearance-none items-center justify-center rounded-lg border-none bg-transparent text-[var(--soromi-text-faint)] transition-colors hover:bg-[var(--soromi-bg-hover)] hover:text-[var(--soromi-text)]"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => setWide((w) => !w)}
            title={wide ? 'Collapse' : 'Expand'}
            className="inline-flex h-[30px] w-[30px] flex-none cursor-pointer appearance-none items-center justify-center rounded-lg border-none bg-transparent text-[var(--soromi-text-faint)] transition-colors hover:bg-[var(--soromi-bg-hover)] hover:text-[var(--soromi-text)]"
          >
            {wide ? (
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M13 6l6 6-6 6M6 6l6 6-6 6" />
              </svg>
            ) : (
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M11 6l-6 6 6 6M18 6l-6 6 6 6" />
              </svg>
            )}
          </button>
          <span className="ml-1 min-w-0 overflow-hidden text-ellipsis whitespace-nowrap font-medium text-[13px] text-[var(--soromi-text)] [font-family:var(--soromi-font-mono)]">
            {name}
          </span>
          <span className="flex-1" />
          {extra}
        </div>
        <div className="flex h-[26px] flex-none items-center overflow-hidden border-[var(--soromi-border-subtle)] border-b px-3">
          <span className="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-[11px] text-[var(--soromi-text-faint)] [font-family:var(--soromi-font-mono)]">
            {subtitle}
          </span>
        </div>
        <div className="flex min-h-0 flex-1 flex-col">{children}</div>
      </div>
    </div>
  )
}
