import { useEffect, useState } from 'react'

//Components
import { TRAY_BUTTON, TRAY_GHOST_BUTTON } from './composer-tray'

//Utils
import { cn } from '../lib/utils'

//Types
import type { SubAgent } from '@soromi/protocol'

/** Status-dot color per sub-agent state (running is the common one). */
const DOT: Record<string, string> = {
  thinking: 'bg-[var(--soromi-warn)]',
  'waiting-input': 'bg-[var(--soromi-warn)]',
  blocked: 'bg-[var(--soromi-danger-soft)]',
  done: 'bg-[var(--soromi-accent)]',
  idle: 'bg-[var(--soromi-text-faint)]',
}

/** "1m 12s" / "48s" from an elapsed seconds count. */
function formatElapsed(seconds: number): string {
  const total = Math.max(0, seconds)
  const minutes = Math.floor(total / 60)
  const secs = total % 60
  return minutes > 0 ? `${minutes}m ${String(secs).padStart(2, '0')}s` : `${secs}s`
}

/** Re-renders once a second (for live elapsed times) while `active`; idle otherwise. */
function useNowSeconds(active: boolean): number {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000))
  useEffect(() => {
    if (!active) return
    const id = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000)
    return () => clearInterval(id)
  }, [active])
  return now
}

const Chevron = ({ open }: { open: boolean }) => (
  <svg
    width="12"
    height="12"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={cn('transition-transform', open && 'rotate-180')}
    aria-hidden="true"
  >
    <path d="M6 9l6 6 6-6" />
  </svg>
)

/**
 * The "N agents working in the background" part of the tab over the chat composer, while the agent
 * has live sub-agents (`Task` calls). Collapsed by default; expands to a list of each sub-agent
 * with its elapsed time. `onStop` interrupts the turn (stopping the background work). With
 * `onOpen`, a sub-agent whose log can be asked for (it has an `id`) opens it on a click.
 */
export function AgentsPanel({
  subagents,
  onStop,
  onOpen,
}: {
  subagents: SubAgent[]
  onStop?: () => void
  onOpen?: (agent: SubAgent) => void
}) {
  const [open, setOpen] = useState(false)
  const now = useNowSeconds(subagents.length > 0)

  if (subagents.length === 0) return null

  return (
    <div className="flex flex-col">
      <div className="flex items-center gap-2.5 py-2 pr-2 pl-3.5">
        <span className="h-2 w-2 flex-none rounded-full bg-[var(--soromi-warn)]" />
        <span className="flex-1 truncate font-medium text-[13px] text-[var(--soromi-text)]">
          {subagents.length} {subagents.length === 1 ? 'agent' : 'agents'} working in the background
        </span>
        <button type="button" onClick={() => setOpen((o) => !o)} className={TRAY_GHOST_BUTTON}>
          {open ? 'Hide' : 'Show'}
          <Chevron open={open} />
        </button>
        {onStop && (
          <button
            type="button"
            onClick={onStop}
            className={cn(
              TRAY_BUTTON,
              'hover:border-[var(--soromi-danger-soft)] hover:bg-[var(--soromi-bg-field)] hover:text-[var(--soromi-danger-soft)]',
            )}
          >
            Stop
          </button>
        )}
      </div>

      {open && (
        <div className="flex flex-col border-[var(--soromi-border-subtle)] border-t px-3.5 py-1">
          {subagents.map((agent, index) => {
            const opens = Boolean(onOpen && agent.id)
            return (
              <button
                type="button"
                key={agent.id ?? `at-${index}`}
                disabled={!opens}
                onClick={() => onOpen?.(agent)}
                title={opens ? 'Show what this agent is doing' : undefined}
                className={cn(
                  '-mx-2 flex appearance-none items-center gap-2.5 rounded-md border-none bg-transparent px-2 py-1.5 text-left',
                  opens ? 'cursor-pointer hover:bg-[var(--soromi-bg-hover)]' : 'cursor-default',
                )}
              >
                <span
                  className={cn(
                    'h-2 w-2 flex-none rounded-full',
                    DOT[agent.status] ?? DOT.thinking,
                  )}
                />
                <span className="min-w-0 flex-1 truncate text-[13px] text-[var(--soromi-text)]">
                  {agent.name}
                </span>
                {agent.started_at != null && (
                  <span className="flex-none text-[12.5px] text-[var(--soromi-text-faint)] tabular-nums">
                    {formatElapsed(now - agent.started_at)}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
