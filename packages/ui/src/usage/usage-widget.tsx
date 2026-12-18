import {
  FILLING_PERCENT,
  FULL_PERCENT,
  type Login,
  groupLoginUsage,
  loginUsageNote,
  sameLogin,
  usageAgentName,
  usageFill,
  usageLevel,
  usagePeak,
  usageResetShort,
  usageWindowShort,
} from '@soromi/core'
import { useState } from 'react'

//Components
import { ProviderIcon } from '../icons/provider-icon'

//Utils
import { cn } from '../lib/utils'

//Types
import type { LoginUsage, UsageWindow } from '@soromi/protocol'

const BARS = {
  room: 'bg-[var(--soromi-text-muted)]',
  filling: 'bg-[var(--soromi-amber)]',
  full: 'bg-[var(--soromi-danger)]',
}
const NUMBERS = {
  room: 'text-[var(--soromi-text-dim)]',
  filling: 'text-[var(--soromi-amber-text)]',
  full: 'text-[var(--soromi-danger)]',
}

export interface UsageWidgetProps {
  /** Usage by login, as far as it is known. */
  usage: LoginUsage[]
  /** The login the session in front runs under. */
  current: Login | null
  /** The workspace's logins: what is shown of `usage` unless every account is. */
  workspace: Login[]
  all: boolean
  onAll: (all: boolean) => void
  loading: boolean
  /** No workspace active: the trigger is inert. */
  disabled?: boolean
  onRefresh: () => void
}

/**
 * Usage in the status bar: how full the plan is that the session in front runs under, and on
 * opening it each account's, the workspace's or everyone's. The host supplies what is known and
 * asks for it; this owns only whether it is open.
 */
export function UsageWidget({
  usage,
  current,
  workspace,
  all,
  onAll,
  loading,
  disabled,
  onRefresh,
}: UsageWidgetProps) {
  const [open, setOpen] = useState(false)
  const now = Date.now() / 1000
  const mine = current && usage.find((one) => sameLogin(one, current))
  const peak = usagePeak(mine?.usage)
  const groups = groupLoginUsage(usage, all ? undefined : workspace)
  const tip = current
    ? `This session runs on ${current.account} · ${usageAgentName(current.agent)}${
        mine?.usage?.windows.length
          ? `. ${mine.usage.windows
              .map((window) => `${usageWindowShort(window.label)} ${Math.round(window.percent)}%`)
              .join(', ')}.`
          : ''
      }`
    : undefined

  return (
    <div className="relative">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        className={cn(
          'flex cursor-pointer appearance-none items-center gap-[7px] rounded-lg border-none bg-transparent px-[10px] py-[5px] font-medium text-[var(--soromi-text-faint)] text-xs transition-colors enabled:hover:bg-[var(--soromi-bg-hover)] enabled:hover:text-[var(--soromi-text-dim)] disabled:cursor-default disabled:opacity-[0.55]',
          open && 'bg-[var(--soromi-bg-hover)]',
        )}
        disabled={disabled}
        title={tip}
        onClick={() => setOpen((o) => !o)}
      >
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M3 3v18h18" />
          <path d="M7 15l3.5-4 3 2.5L21 6" />
        </svg>
        <span className="font-semibold text-[var(--soromi-text-dim)]">Usage</span>
        {current && (
          <>
            <ProviderIcon provider={current.agent} size={13} />
            <span className="max-w-[110px] truncate">{current.account}</span>
          </>
        )}
        {peak !== null && (
          <span className={cn('font-semibold', NUMBERS[usageLevel(peak)])}>{peak}%</span>
        )}
        <svg
          className={cn('transition-transform', open && 'rotate-180')}
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M18 15l-6-6-6 6" />
        </svg>
      </button>

      {open && (
        <>
          {/** biome-ignore lint/a11y/noStaticElementInteractions: click-away backdrop. */}
          {/** biome-ignore lint/a11y/useKeyWithClickEvents: click-away backdrop. */}
          <div className="fixed inset-0 z-[60]" onClick={() => setOpen(false)} />
          <div
            role="dialog"
            aria-label="Usage"
            className="absolute bottom-10 left-1 z-[61] flex max-h-[min(780px,calc(100vh-90px))] w-[392px] flex-col overflow-hidden rounded-[14px] border border-[var(--soromi-border)] bg-[var(--soromi-bg-rail)] [box-shadow:var(--soromi-shadow-float)]"
          >
            <div className="flex flex-none items-center gap-1 px-3.5 pt-3.5 pb-2">
              <span className="mr-auto font-semibold text-[13.5px] text-[var(--soromi-text)]">
                Usage
              </span>
              <Scope label="This workspace" on={!all} onPick={() => onAll(false)} />
              <Scope label="All accounts" on={all} onPick={() => onAll(true)} />
              <button
                type="button"
                className="ml-0.5 flex h-6 w-6 cursor-pointer appearance-none items-center justify-center rounded-md border-none bg-transparent text-[var(--soromi-text-faint)] enabled:hover:bg-[var(--soromi-bg-hover)] enabled:hover:text-[var(--soromi-text-dim)]"
                onClick={onRefresh}
                aria-label="Read usage again"
                disabled={loading}
              >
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
                  className={cn(loading && 'animate-spin')}
                >
                  <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                  <path d="M21 3v6h-6" />
                </svg>
              </button>
            </div>

            <div className="flex min-h-0 flex-1 flex-col divide-y divide-[var(--soromi-border-subtle)] overflow-y-auto px-3.5 pb-1.5">
              {groups.length === 0 && (
                <div className="py-6 text-center text-[12.5px] text-[var(--soromi-text-muted)]">
                  {loading ? 'Reading usage…' : 'No account is signed in.'}
                </div>
              )}
              {groups.map((group) => (
                <section key={group.account} className="flex flex-col gap-3 py-3">
                  <h3 className="m-0 font-semibold text-[13px] text-[var(--soromi-text)]">
                    {group.account}
                  </h3>
                  {group.logins.map((one) => (
                    <LoginRow
                      key={one.agent}
                      one={one}
                      inUse={current !== null && sameLogin(current, one)}
                      now={now}
                    />
                  ))}
                </section>
              ))}
            </div>

            <div className="flex flex-none items-center justify-between gap-3 border-[var(--soromi-border-subtle)] border-t px-3.5 py-2.5 text-[11px] text-[var(--soromi-text-muted)]">
              <span>Turns amber and red as a limit gets close.</span>
              <span className="flex flex-none gap-3">
                <Legend className="bg-[var(--soromi-amber)]" label={`${FILLING_PERCENT}%+`} />
                <Legend className="bg-[var(--soromi-danger)]" label={`${FULL_PERCENT}%+`} />
              </span>
            </div>
          </div>
        </>
      )}
    </div>
  )
}

/** One login: its agent and plan, and each of its windows. */
function LoginRow({ one, inUse, now }: { one: LoginUsage; inUse: boolean; now: number }) {
  const note = loginUsageNote(one)
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2 text-[var(--soromi-text)]">
        <ProviderIcon provider={one.agent} size={14} />
        <span className="text-[12.5px] text-[var(--soromi-text)]">{usageAgentName(one.agent)}</span>
        {one.usage?.plan && (
          <span className="text-[11.5px] text-[var(--soromi-text-faint)] capitalize">
            {one.usage.plan}
          </span>
        )}
        {inUse && (
          <span className="ml-auto rounded-full bg-[var(--soromi-accent-dim)] px-[7px] py-px text-[11px] text-[var(--soromi-accent)]">
            In use
          </span>
        )}
      </div>
      {note ? (
        <p
          className={cn(
            'm-0 text-[11.5px] leading-[1.45]',
            one.signedIn ? 'text-[var(--soromi-text-faint)]' : 'text-[var(--soromi-amber-text)]',
          )}
        >
          {note}
        </p>
      ) : (
        one.usage?.windows.map((window) => (
          <WindowRow key={window.label} window={window} now={now} />
        ))
      )}
    </div>
  )
}

function WindowRow({ window, now }: { window: UsageWindow; now: number }) {
  const level = usageLevel(window.percent)
  return (
    <div className="flex items-center gap-2.5 text-[11.5px]">
      <span className="w-12 flex-none truncate text-[var(--soromi-text-muted)]">
        {usageWindowShort(window.label)}
      </span>
      <span className="h-[5px] min-w-0 flex-1 overflow-hidden rounded-full bg-[var(--soromi-bg-active)]">
        <span
          className={cn('block h-full rounded-full', BARS[level])}
          style={{ width: `${usageFill(window.percent) * 100}%` }}
        />
      </span>
      <span
        className={cn(
          'w-9 flex-none text-right font-semibold text-[12.5px] tabular-nums',
          NUMBERS[level],
        )}
      >
        {Math.round(window.percent)}%
      </span>
      <span className="w-[98px] flex-none whitespace-nowrap text-right text-[var(--soromi-text-faint)]">
        {window.resetsAt !== undefined && usageResetShort(window.resetsAt, now)}
      </span>
    </div>
  )
}

function Scope({ label, on, onPick }: { label: string; on: boolean; onPick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onPick}
      className={cn(
        'cursor-pointer appearance-none rounded-[6px] border-none px-2.5 py-1 text-[12px] transition-colors',
        on
          ? 'bg-[var(--soromi-bg-active)] text-[var(--soromi-text)]'
          : 'bg-transparent text-[var(--soromi-text-muted)] hover:text-[var(--soromi-text)]',
      )}
    >
      {label}
    </button>
  )
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span aria-hidden className={cn('h-1.5 w-1.5 rounded-full', className)} />
      {label}
    </span>
  )
}
