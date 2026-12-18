//Packages
import { cn } from '@soromi/ui'

//Types
import type { ReactNode } from 'react'

/**
 * One page of Settings: its title and what it is for, an action at the right (adding one, say),
 * then its groups. Compact, as a desktop's settings are: small type, rows rather than cards.
 */
export function SettingsPage({
  title,
  description,
  action,
  children,
}: {
  title: string
  description?: ReactNode
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="flex flex-col gap-7">
      <header className="flex items-end justify-between gap-6">
        <div className="min-w-0">
          <h2 className="m-0 font-medium text-[22px] text-[var(--soromi-text)] tracking-[-0.01em]">
            {title}
          </h2>
          {description && (
            <p className="m-0 mt-2 max-w-[640px] text-[14px] text-[var(--soromi-text-muted)] leading-[1.6]">
              {description}
            </p>
          )}
        </div>
        {action && <div className="flex flex-none items-center gap-2">{action}</div>}
      </header>
      {children}
    </section>
  )
}

/**
 * A group of settings: a small label, its rows together on one card with a hairline between them,
 * and a line under it on what they do.
 */
export function SettingsGroup({
  label,
  hint,
  action,
  children,
}: {
  label?: string
  hint?: ReactNode
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-2">
      {(label || action) && (
        <div className="flex items-center justify-between gap-3 px-1">
          {label && (
            <span className="font-semibold text-[11px] text-[var(--soromi-text-faint)] uppercase tracking-[0.08em]">
              {label}
            </span>
          )}
          {action}
        </div>
      )}
      <div className="flex flex-col divide-y divide-[var(--soromi-border-subtle)] overflow-hidden rounded-[12px] border border-[var(--soromi-border)] [&>button:not(:last-child)]:![border-bottom-style:solid]">
        {children}
      </div>
      {hint && (
        <p className="m-0 px-1 text-[12px] text-[var(--soromi-text-faint)] leading-[1.5]">{hint}</p>
      )}
    </div>
  )
}

/** One row of a group: what it is on the left, with a line on it, and its control on the right. */
export function SettingsRow({
  title,
  description,
  control,
  className,
  children,
}: {
  title: ReactNode
  description?: ReactNode
  control?: ReactNode
  className?: string
  children?: ReactNode
}) {
  return (
    <div className={cn('flex min-h-[52px] items-center gap-6 px-4 py-3', className)}>
      <div className="min-w-0 flex-1">
        <div className="text-[13px] text-[var(--soromi-text)]">{title}</div>
        {description && (
          <div className="mt-0.5 text-[12px] text-[var(--soromi-text-faint)] leading-[1.45]">
            {description}
          </div>
        )}
        {children}
      </div>
      {control && <div className="flex flex-none items-center gap-2">{control}</div>}
    </div>
  )
}

/** A small, quiet button for a page's or a group's action. */
export const SETTINGS_BUTTON =
  'inline-flex h-8 cursor-pointer appearance-none items-center gap-1.5 rounded-[8px] border border-[var(--soromi-border)] bg-transparent px-3 font-medium text-[12.5px] text-[var(--soromi-text-dim)] transition-colors hover:bg-[var(--soromi-bg-hover)] hover:text-[var(--soromi-text)] disabled:cursor-default disabled:opacity-50 disabled:hover:bg-transparent'

/** The same, in the accent: the one thing a page asks for. */
export const SETTINGS_PRIMARY =
  'inline-flex h-8 cursor-pointer appearance-none items-center gap-1.5 rounded-[8px] border-none bg-[var(--soromi-accent)] px-3 font-semibold text-[12.5px] text-[var(--soromi-accent-on)] transition-colors hover:bg-[var(--soromi-accent-hover)] disabled:cursor-default disabled:bg-[var(--soromi-bg-hover)] disabled:text-[var(--soromi-text-faint)]'

/** An icon-only button inside a row. */
export const SETTINGS_ICON =
  'inline-flex h-7 w-7 cursor-pointer appearance-none items-center justify-center rounded-[7px] border-none bg-transparent text-[var(--soromi-text-faint)] transition-colors hover:bg-[var(--soromi-bg-hover)] hover:text-[var(--soromi-text)]'

/** A text box that sits in a row. */
export const SETTINGS_FIELD =
  'h-8 w-[300px] rounded-[8px] border border-[var(--soromi-border)] bg-[var(--soromi-bg-field)] px-2.5 text-[12.5px] text-[var(--soromi-text)] outline-none transition-colors placeholder:text-[var(--soromi-text-ghost)] focus:border-[var(--soromi-accent)] [font-family:var(--soromi-font-mono)]'

/** A small label over a group, with an action at its right. */
export function GroupLabel({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 px-1">
      <span className="font-semibold text-[11px] text-[var(--soromi-text-muted)] uppercase tracking-[0.1em]">
        {children}
      </span>
      {action}
    </div>
  )
}

/** The way back from something opened within a section. */
export function BackLink({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-fit cursor-pointer appearance-none items-center gap-2 border-none bg-transparent p-0 text-[13.5px] text-[var(--soromi-text-muted)] hover:text-[var(--soromi-text)]"
    >
      <Chevron className="rotate-180" />
      {label}
    </button>
  )
}

export function Chevron({ className }: { className?: string }) {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn('flex-none', className)}
    >
      <path d="M9 6l6 6-6 6" />
    </svg>
  )
}

/** The tile an account goes by: its first letter. */
export function AccountTile({ name, size = 34 }: { name: string; size?: number }) {
  return (
    <span
      aria-hidden
      className="flex flex-none items-center justify-center rounded-[10px] bg-[var(--soromi-accent-dim)] font-semibold text-[var(--soromi-accent)]"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.37) }}
    >
      {name.charAt(0).toUpperCase()}
    </span>
  )
}

const TONES = {
  ok: 'bg-[var(--soromi-accent-dim)] text-[var(--soromi-accent)]',
  warn: 'bg-[color-mix(in_srgb,var(--soromi-amber)_14%,transparent)] text-[var(--soromi-amber-text)]',
  bad: 'bg-[color-mix(in_srgb,var(--soromi-danger)_14%,transparent)] text-[var(--soromi-danger)]',
  off: 'bg-[var(--soromi-bg-hover)] text-[var(--soromi-text-muted)]',
}

/** How something stands, in a word. */
export function Badge({ label, tone }: { label: string; tone: keyof typeof TONES }) {
  return (
    <span
      className={cn(
        'flex-none whitespace-nowrap rounded-full px-[7px] py-px text-[11px]',
        TONES[tone],
      )}
    >
      {label}
    </span>
  )
}

/** A dot for what wants the person. */
export function WarnDot() {
  return (
    <span
      aria-hidden
      className="inline-block h-1.5 w-1.5 flex-none rounded-full bg-[var(--soromi-amber)]"
    />
  )
}

/** A dialog's text box and the label over it. */
export const DIALOG_FIELD =
  'box-border h-9 w-full rounded-[9px] border border-[var(--soromi-border)] bg-transparent px-3 text-[13px] text-[var(--soromi-text)] outline-none transition-colors placeholder:text-[var(--soromi-text-ghost)] focus:border-[var(--soromi-accent)]'
export const DIALOG_LABEL = 'mb-1.5 block text-[12.5px] text-[var(--soromi-text-muted)]'

/** A quiet action in text. */
export const TEXT_ACTION =
  'cursor-pointer appearance-none border-none bg-transparent p-0 text-[13px] text-[var(--soromi-text-dim)] transition-colors hover:text-[var(--soromi-text)]'

/** Something gone wrong, where it happened. */
export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <div
      role="alert"
      className="rounded-[10px] bg-[color-mix(in_srgb,var(--soromi-danger)_14%,transparent)] px-3.5 py-2.5 text-[12.5px] text-[var(--soromi-danger)] leading-[1.5]"
    >
      {children}
    </div>
  )
}
