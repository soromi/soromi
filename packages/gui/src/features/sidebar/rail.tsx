import { useEffect, useMemo, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'

//Packages
import {
  sessionStatus,
  tint,
  useClientStore,
  useTransport,
  viewedStatus,
  workspaceColor,
  workspaceInitials,
} from '@soromi/client'
import { cn } from '@soromi/ui'

//Store
import { useAppStore } from '@/stores/app-store'

//Utils
import { modLabel } from '@/lib/platform'

//Icons
import PlusSvg from '@/assets/icons/plus.svg?react'

//Types
import type { WorkspaceInfo } from '@soromi/client'

/** The states a tile's badge counts: the sessions that want the person (see `needsYou`). */
const WANTS_YOU = new Set(['blocked', 'waiting-input', 'done'])

/**
 * The rail: one tile per workspace, in order, in the workspace's color, with "new workspace"
 * below. A tile's badge is how many of its sessions want the person; failing that, an amber corner
 * says one is running. The active one is marked by a bar at its left. Tiles drag to reorder, and
 * ⌘1–9 (Ctrl elsewhere) jumps by position, which the tiles hint at while the modifier is held.
 */
export function Rail({ modHeld }: { modHeld: boolean }) {
  const transport = useTransport()
  const workspaces = useClientStore((s) => s.workspaces)
  const { active, activeSession, seen, select, openCreateSpace } = useAppStore(
    useShallow((s) => ({
      active: s.active,
      activeSession: s.activeSession,
      seen: s.seen,
      select: s.select,
      openCreateSpace: s.openCreateSpace,
    })),
  )

  // Drag-to-reorder with pointer events (native HTML5 DnD is unreliable in the desktop webview).
  // `order` is the optimistic order held until the daemon's list matches it; `drag` is the tile
  // being moved and the slot the line marks (0..n, where n means "after the last tile").
  const [order, setOrder] = useState<string[] | null>(null)
  const [drag, setDrag] = useState<{ name: string; insertAt: number } | null>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const ordered = useMemo(() => {
    if (!order) return workspaces
    const byName = new Map(workspaces.map((w) => [w.name, w]))
    const out: WorkspaceInfo[] = []
    for (const name of order) {
      const w = byName.get(name)
      if (w) out.push(w)
    }
    for (const w of workspaces) if (!order.includes(w.name)) out.push(w)
    return out
  }, [workspaces, order])

  useEffect(() => {
    if (
      order &&
      workspaces.length === order.length &&
      workspaces.every((w, i) => w.name === order[i])
    ) {
      setOrder(null)
    }
  }, [workspaces, order])

  // Which slot the pointer's Y is over: the first tile whose vertical midpoint sits below it, else
  // the end.
  const insertIndexForY = (y: number): number => {
    const tiles = listRef.current?.querySelectorAll<HTMLElement>('[data-ws]')
    if (!tiles) return 0
    let i = 0
    for (const tile of tiles) {
      const rect = tile.getBoundingClientRect()
      if (y < rect.top + rect.height / 2) return i
      i += 1
    }
    return i
  }

  const commitReorder = (from: string, insertAt: number) => {
    const base = order ?? ordered.map((w) => w.name)
    const names = base.slice()
    const fi = names.indexOf(from)
    if (fi < 0) return
    // Removing the dragged tile first shifts every later slot up by one.
    const ti = fi < insertAt ? insertAt - 1 : insertAt
    names.splice(fi, 1)
    names.splice(ti, 0, from)
    if (names.every((n, i) => n === base[i])) return
    setOrder(names)
    transport.send({ type: 'reorder-spaces', order: names })
  }

  // A press on a tile: a real move (past a small threshold) becomes a reorder; a press without
  // movement falls through to the tile's click (select).
  const startReorder = (name: string, event: React.PointerEvent) => {
    if (event.button !== 0) return
    const startY = event.clientY
    document.body.style.userSelect = 'none'
    let moving = false
    const onMove = (move: PointerEvent) => {
      if (!moving && Math.abs(move.clientY - startY) < 4) return
      if (!moving) {
        moving = true
        document.body.style.cursor = 'grabbing'
      }
      setDrag({ name, insertAt: insertIndexForY(move.clientY) })
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
      setDrag((d) => {
        if (d) commitReorder(d.name, d.insertAt)
        return null
      })
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const names = useMemo(() => ordered.map((w) => w.name), [ordered])

  return (
    <div className="flex w-[58px] flex-none flex-col items-center gap-1 border-[var(--soromi-border-subtle)] border-r pt-2 pb-2.5">
      <div
        ref={listRef}
        className="flex min-h-0 w-full flex-1 flex-col items-center gap-1 overflow-y-auto overflow-x-hidden"
      >
        {ordered.map((workspace, index) => {
          const on = workspace.name === active
          // Its sessions as this window shows them: the one on screen is always seen.
          const current = activeSession[workspace.name]
          let wanting = 0
          let running = false
          for (const session of workspace.sessions) {
            const status = viewedStatus(
              session,
              on && session.id === current ? Number.POSITIVE_INFINITY : seen[session.id],
            )
            if (WANTS_YOU.has(status)) wanting += 1
            if (sessionStatus(session) === 'thinking') running = true
          }
          const kbd = index < 9 ? `${modLabel}${index + 1}` : null
          const color = workspaceColor(workspace.name, workspace.color)
          return (
            <div
              key={workspace.name}
              data-ws={workspace.name}
              className={cn(
                'flex-none rounded-[10px]',
                // Accent line marking where the dragged tile will land: above this one, or below
                // it when it's the last one and the drop is at the very end.
                drag != null &&
                  drag.insertAt === index &&
                  'shadow-[0_-3px_0_-1px_var(--soromi-accent)]',
                drag != null &&
                  drag.insertAt === ordered.length &&
                  index === ordered.length - 1 &&
                  'shadow-[0_3px_0_-1px_var(--soromi-accent)]',
              )}
              style={{ opacity: drag?.name === workspace.name ? 0.4 : 1 }}
            >
              <button
                type="button"
                title={kbd ? `${workspace.name}  ${kbd}` : workspace.name}
                aria-label={workspace.name}
                aria-pressed={on}
                onClick={() => select(workspace.name)}
                onPointerDown={(e) => startReorder(workspace.name, e)}
                className="group relative flex h-11 w-[46px] cursor-pointer appearance-none items-center justify-center border-none bg-transparent p-0"
              >
                <span
                  className={cn(
                    '-translate-y-1/2 absolute top-1/2 left-0 w-[3px] rounded-r-[3px] transition-[height]',
                    on ? 'h-[26px]' : 'h-0',
                  )}
                  style={{ background: color }}
                />
                <span
                  className="flex h-[34px] w-[34px] items-center justify-center rounded-[10px] font-semibold text-[13px] transition-[background-color,color] group-hover:[filter:brightness(1.12)]"
                  style={{
                    background: tint(color, on ? 26 : 12),
                    color: on ? color : tint(color, 85),
                  }}
                >
                  {workspaceInitials(workspace.name, names)}
                </span>
                {wanting > 0 ? (
                  <span
                    title={`${wanting} ${wanting === 1 ? 'session needs' : 'sessions need'} you`}
                    className="absolute top-px right-px box-border flex h-[17px] min-w-[17px] items-center justify-center rounded-[6px] border-2 border-[var(--soromi-bg-shell)] bg-[var(--soromi-accent)] px-1 font-bold text-[10px] text-[var(--soromi-accent-on)]"
                  >
                    {wanting}
                  </span>
                ) : running ? (
                  <span
                    title="Running"
                    className="absolute top-0.5 right-0.5 h-3 w-3 rounded-[4px] border-2 border-[var(--soromi-bg-shell)] bg-[var(--soromi-amber)] motion-safe:animate-status-pulse"
                  />
                ) : null}
                {kbd && modHeld && (
                  <span className="-bottom-[3px] -translate-x-1/2 absolute left-1/2 rounded-[4px] bg-[var(--soromi-bg-active)] px-1 text-[9px] text-[var(--soromi-text-dim)] [font-family:var(--soromi-font-mono)]">
                    {kbd}
                  </span>
                )}
              </button>
            </div>
          )
        })}
      </div>

      <button
        type="button"
        title="New workspace"
        aria-label="New workspace"
        onClick={openCreateSpace}
        className="flex h-[34px] w-[34px] flex-none cursor-pointer appearance-none items-center justify-center rounded-[10px] border border-[var(--soromi-border)] border-dashed bg-transparent text-[var(--soromi-text-faint)] hover:border-[var(--soromi-accent)] hover:text-[var(--soromi-accent)]"
      >
        <PlusSvg width={15} height={15} />
      </button>
    </div>
  )
}
