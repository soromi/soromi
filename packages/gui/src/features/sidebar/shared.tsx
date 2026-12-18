import { useEffect, useState } from 'react'

//Packages
import { cn } from '@soromi/ui'

//Utils
import { isMac } from '@/lib/platform'

//Types
import type { Status } from '@soromi/protocol'

/** Per-status dot color and label for a session: amber = running, blue = waiting on you, red =
 * blocked, green = finished and not yet seen, gray = idle. Working/waiting pulse to draw the eye;
 * `text` is the color its reason line is written in. */
export const AGENT_STATE: Record<
  Status,
  { dot: string; pulse: boolean; label: string; text: string }
> = {
  thinking: {
    dot: 'var(--soromi-warn)',
    pulse: true,
    label: 'Running',
    text: 'var(--soromi-amber-text)',
  },
  'waiting-input': {
    dot: 'var(--soromi-info)',
    pulse: true,
    label: 'Waiting for you',
    text: 'var(--soromi-info)',
  },
  blocked: {
    dot: 'var(--soromi-danger)',
    pulse: false,
    label: 'Blocked',
    text: 'var(--soromi-danger)',
  },
  done: {
    dot: 'var(--soromi-accent)',
    pulse: false,
    label: 'Finished',
    text: 'var(--soromi-accent)',
  },
  idle: {
    dot: 'var(--soromi-text-faint)',
    pulse: false,
    label: 'Idle',
    text: 'var(--soromi-text-faint)',
  },
}

/** A small square button in the pane's header row. */
export const ICON_BUTTON =
  'flex h-[26px] w-[26px] flex-none cursor-pointer appearance-none items-center justify-center rounded-[7px] border-none bg-transparent text-[var(--soromi-text-faint)] hover:bg-[var(--soromi-bg-hover)] hover:text-[var(--soromi-text-dim)]'

/** A workspace's name and color at the end of a row that lists sessions from several. */
export function WorkspaceChip({ name, color }: { name: string; color: string }) {
  return (
    <span className="inline-flex max-w-[40%] flex-none items-center gap-[5px] rounded-[4px] bg-[var(--soromi-bg-hover)] py-px pr-[7px] pl-[5px] text-[10.5px] text-[var(--soromi-text-muted)]">
      <span className="h-[7px] w-[7px] flex-none rounded-[2px]" style={{ background: color }} />
      <span className="truncate">{name}</span>
    </span>
  )
}

/** A status dot; running/waiting pulse (motion-safe). `title` names the state on hover. */
export function Dot({
  color,
  pulse,
  size = 6,
  title,
}: {
  color: string
  pulse: boolean
  size?: number
  title?: string
}) {
  return (
    <span
      title={title}
      className={cn('flex-none rounded-full', pulse && 'motion-safe:animate-status-pulse')}
      style={{ width: size, height: size, background: color }}
    />
  )
}

/** An ✕: closes a session on its row. */
export function CloseGlyph({ size }: { size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  )
}

/** A push pin, filled when the session is pinned. */
export function PinGlyph({ size, filled }: { size: number; filled: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9 4h6l-1 6 4 4H6l4-4z" />
      <path d="M12 14v6" />
    </svg>
  )
}

/** A chevron pointing right, or down when `open`. */
export function Chevron({ open, size = 10 }: { open: boolean; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn('transition-transform', open && 'rotate-90')}
      aria-hidden="true"
    >
      <path d="M9 6l6 6-6 6" />
    </svg>
  )
}

/** A magnifier, for the search toggle and the search field. */
export function SearchGlyph({ size = 14 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="M21 21l-4.3-4.3" />
    </svg>
  )
}

/** Tracks whether the workspace-jump modifier (⌘ on macOS, Ctrl elsewhere) is held, so the
 * tiles' shortcut hints only appear while it is. */
export function useModifierHeld(): boolean {
  const [held, setHeld] = useState(false)
  useEffect(() => {
    const on = (e: KeyboardEvent) => setHeld(isMac ? e.metaKey : e.ctrlKey)
    const off = () => setHeld(false)
    window.addEventListener('keydown', on)
    window.addEventListener('keyup', on)
    window.addEventListener('blur', off)
    return () => {
      window.removeEventListener('keydown', on)
      window.removeEventListener('keyup', on)
      window.removeEventListener('blur', off)
    }
  }, [])
  return held
}

/** The time in Unix seconds, ticking once a minute: often enough for the rows' "5m"-style ages. */
export function useMinuteClock(): number {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000))
  useEffect(() => {
    const timer = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 60_000)
    return () => clearInterval(timer)
  }, [])
  return now
}

/** Wires a pointer-move handler to window until pointerup, with a body cursor while dragging. */
export function endDrag(onMove: (event: PointerEvent) => void, cursor: string) {
  const onUp = () => {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    document.body.style.cursor = ''
    document.body.style.userSelect = ''
  }
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  document.body.style.cursor = cursor
  document.body.style.userSelect = 'none'
}
