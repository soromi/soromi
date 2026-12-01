import { contextPercent, isContextFilling } from '@soromi/core'
import { useState } from 'react'

//Components
import { ConfirmDialog } from '../components/ui/alert-dialog'
import { TRAY_GHOST_BUTTON } from './composer-tray'

//Utils
import { cn } from '../lib/utils'

const Spinner = () => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    className="animate-spin"
    aria-hidden="true"
  >
    <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
    <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
  </svg>
)

/**
 * A warning in the tab over the composer when the conversation is filling the model's context
 * window, offering the same choices Claude's interactive flow does: compact (summarize to free
 * space) or clear (reset history). Shown once usage crosses the threshold; dismissable.
 * `tokens`/`limit` drive the percent. `busy` (a turn/command running) disables the actions and,
 * once one is clicked, shows a spinner until it finishes — compaction takes a while, so this stops
 * double-triggering it.
 */
export function ContextBanner({
  tokens,
  limit,
  busy = false,
  pending = null,
  onCompact,
  onClear,
}: {
  tokens: number
  limit: number
  /** Disables the actions (a turn/command is running). */
  busy?: boolean
  /** The command currently running (shows a spinner on its button). */
  pending?: '/compact' | '/clear' | null
  onCompact: () => void
  onClear: () => void
}) {
  const [dismissed, setDismissed] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  const pct = contextPercent(tokens, limit)

  if (!isContextFilling(tokens, limit) || dismissed) return null

  return (
    <div className="flex items-center gap-2.5 py-2 pr-2 pl-3.5">
      <span className="h-2 w-2 flex-none rounded-full bg-[var(--soromi-amber)]" />
      <span className="min-w-0 flex-1 text-[13px] text-[var(--soromi-text-dim)]">
        Context is {pct}% full — the agent will compact it soon on its own.
      </span>
      <button
        type="button"
        disabled={busy}
        onClick={onCompact}
        className="flex-none inline-flex cursor-pointer appearance-none items-center gap-1.5 rounded-md border-none bg-[var(--soromi-amber)] px-2.5 py-1 font-semibold text-[12.5px] text-[var(--soromi-amber-on)] transition-colors hover:bg-[var(--soromi-amber-hover)] disabled:cursor-default disabled:opacity-70"
      >
        {pending === '/compact' && <Spinner />}
        Compact
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => setConfirmClear(true)}
        className={cn(TRAY_GHOST_BUTTON, 'hover:text-[var(--soromi-danger-soft)]')}
      >
        {pending === '/clear' && <Spinner />}
        Clear
      </button>

      <ConfirmDialog
        open={confirmClear}
        onOpenChange={setConfirmClear}
        title="Clear conversation?"
        destructive
        confirmLabel="Clear"
        onConfirm={onClear}
      >
        This wipes the entire conversation history — the agent loses all prior context and starts
        fresh. This can't be undone. (To just free up space, use Compact instead.)
      </ConfirmDialog>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="Dismiss"
        className="flex h-6 w-6 flex-none cursor-pointer appearance-none items-center justify-center rounded-md border-none bg-transparent text-[var(--soromi-text-faint)] hover:text-[var(--soromi-text-dim)]"
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </div>
  )
}
