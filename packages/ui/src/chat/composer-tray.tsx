import type { ReactNode } from 'react'

/**
 * What stands over the chat composer (the context warning, the agents at work, the queue), as one
 * tab that comes out of the composer's top edge: a little narrower than it, open at the bottom where
 * it meets the composer's border. Each part is split from the next by a hairline; with none of them
 * showing, the tab is not drawn at all.
 */
export function ComposerTray({ children }: { children: ReactNode }) {
  return (
    <div className="mx-3 flex flex-col divide-y divide-[var(--soromi-border-subtle)] rounded-t-[12px] border border-[var(--soromi-border)] border-b-0 bg-[var(--soromi-bg-tray)] empty:hidden">
      {children}
    </div>
  )
}

/** A bordered button in the tray: the one action a part offers. */
export const TRAY_BUTTON =
  'flex-none inline-flex cursor-pointer appearance-none items-center gap-1.5 rounded-md border border-[var(--soromi-border)] bg-[var(--soromi-bg-field)] px-2.5 py-1 font-medium text-[12.5px] text-[var(--soromi-text-dim)] transition-colors hover:bg-[var(--soromi-bg-hover)] hover:text-[var(--soromi-text)] disabled:cursor-default disabled:opacity-50'

/** A borderless button in the tray, for the lesser choices beside it. */
export const TRAY_GHOST_BUTTON =
  'flex-none inline-flex cursor-pointer appearance-none items-center gap-1.5 rounded-md border-none bg-transparent px-2 py-1 font-medium text-[12.5px] text-[var(--soromi-text-faint)] transition-colors hover:text-[var(--soromi-text-dim)] disabled:cursor-default disabled:opacity-50'
