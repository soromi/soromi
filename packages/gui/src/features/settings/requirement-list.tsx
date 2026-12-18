import { useState } from 'react'

//Packages
import { applicable, firstWay, isRequirementBusy, requirementLine } from '@soromi/client'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Spinner,
  cn,
} from '@soromi/ui'

//Utils
import { copyText, openExternal } from '@/lib/host'

//Components
import { Badge, Chevron, SETTINGS_BUTTON, SETTINGS_PRIMARY } from './layout'

//Types
import type { Requirement, RequirementStep } from '@soromi/protocol'
import type { useRequirements } from './use-requirements'

const LINK =
  'cursor-pointer appearance-none border-none bg-transparent p-0 text-[12.5px] text-[var(--soromi-accent)] underline-offset-2 hover:underline'
const MONO = '[font-family:var(--soromi-font-mono)]'

/** What an integration needs on this computer, and what it can do more with, each with how it
 * stands and what there is to do. */
export function RequirementList({
  ids: all,
  uses = [],
  machine,
}: {
  ids: string[]
  /** Those of the ids that do not have to be there. */
  uses?: string[]
  machine: ReturnType<typeof useRequirements>
}) {
  const ids = applicable(all, machine.requirements)
  const known = ids.flatMap((id) => machine.requirements[id] ?? [])
  return (
    <div className="flex flex-col divide-y divide-[var(--soromi-border-subtle)] overflow-hidden rounded-[12px] border border-[var(--soromi-border)]">
      {known.length < ids.length && (
        <div className="flex items-center gap-2.5 px-4 py-3 text-[13px] text-[var(--soromi-text-muted)]">
          <Spinner size={13} className="text-[var(--soromi-text-faint)]" />
          Looking at what's installed…
        </div>
      )}
      {known.map((one) => (
        <RequirementRow
          key={one.id}
          requirement={one}
          optional={uses.includes(one.id)}
          step={machine.steps[one.id]}
          onInstall={(way) => machine.install(one.id, way)}
          onSignIn={() => machine.signIn(one.id)}
          onCancel={() => machine.cancel(one.id)}
        />
      ))}
    </div>
  )
}

function RequirementRow({
  requirement,
  optional,
  step,
  onInstall,
  onSignIn,
  onCancel,
}: {
  requirement: Requirement
  optional: boolean
  step: RequirementStep | undefined
  onInstall: (way: string) => void
  onSignIn: () => void
  onCancel: () => void
}) {
  const [picked, setPicked] = useState<string | null>(null)
  const ways = requirement.installs
  const way = ways.find((one) => one.id === picked) ?? firstWay(requirement)
  const there = requirement.command !== undefined
  const busy = isRequirementBusy(step)
  const line = requirementLine(requirement, optional)
  const signsIn = there && requirement.signsIn && requirement.signedIn !== true

  return (
    <div className="flex flex-col gap-2.5 px-4 py-3.5">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1 leading-[1.45]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[13.5px] text-[var(--soromi-text)]">{requirement.name}</span>
            <Badge label={line.label} tone={line.tone} />
          </div>
          <div
            title={requirement.path}
            className={cn('truncate text-[12px] text-[var(--soromi-text-muted)]', there && MONO)}
          >
            {there ? requirement.path : requirement.about}
          </div>
        </div>
        {busy ? (
          <button type="button" className={SETTINGS_BUTTON} onClick={onCancel}>
            Cancel
          </button>
        ) : !there && way?.page ? (
          <button
            type="button"
            className={optional ? SETTINGS_BUTTON : SETTINGS_PRIMARY}
            onClick={() => way.page && openExternal(way.page)}
          >
            Open {way.label}
          </button>
        ) : !there && way?.command ? (
          <button
            type="button"
            className={optional ? SETTINGS_BUTTON : SETTINGS_PRIMARY}
            disabled={way.missing !== undefined}
            onClick={() => onInstall(way.id)}
          >
            Install
          </button>
        ) : (
          signsIn && (
            <button type="button" className={SETTINGS_BUTTON} onClick={onSignIn}>
              Sign in
            </button>
          )
        )}
      </div>

      {!there && !busy && way && (
        <div className="flex flex-col gap-1.5">
          {way.command && (
            <button
              type="button"
              title="Copy"
              onClick={() => way.command && copyText(way.command)}
              className={cn(
                'cursor-pointer select-text appearance-none break-all rounded-[8px] border-none bg-[var(--soromi-bg-hover)] px-2.5 py-2 text-left text-[12px] text-[var(--soromi-text-dim)]',
                MONO,
              )}
            >
              {way.command}
            </button>
          )}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[var(--soromi-text-muted)]">
            {way.missing && <span>{way.missing} isn't installed on this computer.</span>}
            {ways.length > 1 && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button type="button" className={cn(LINK, 'inline-flex items-center gap-1')}>
                    With {way.label}
                    <Chevron className="rotate-90" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="min-w-[230px]">
                  {ways.map((one) => (
                    <DropdownMenuItem
                      key={one.id}
                      disabled={one.missing !== undefined}
                      onSelect={() => setPicked(one.id)}
                      className={cn(
                        'flex items-center justify-between gap-4',
                        one.id === way.id && 'text-[var(--soromi-accent)]',
                      )}
                    >
                      <span>{one.label}</span>
                      {one.missing && (
                        <span className="text-[11.5px] text-[var(--soromi-text-faint)]">
                          Needs {one.missing}
                        </span>
                      )}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            <button type="button" className={LINK} onClick={() => openExternal(requirement.docs)}>
              Instructions
            </button>
          </div>
        </div>
      )}

      <Progress step={step} there={there} />
    </div>
  )
}

/** How what was asked of it is going: its last line, the page to sign in on, or why it failed. */
function Progress({ step, there }: { step: RequirementStep | undefined; there: boolean }) {
  if (step?.state === 'running') {
    const start = step.action === 'install' ? 'Installing…' : 'Starting the sign-in…'
    return (
      <div className="flex min-w-0 items-center gap-2 text-[12.5px] text-[var(--soromi-amber-text)]">
        <Spinner size={12} className="flex-none text-[var(--soromi-amber-text)]" />
        <span title={step.line} className={cn('min-w-0 truncate', step.line && MONO)}>
          {step.line ?? start}
        </span>
      </div>
    )
  }
  if (step?.state === 'page') {
    return (
      <div className="flex flex-col gap-2 text-[12.5px] text-[var(--soromi-text-dim)]">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[var(--soromi-amber-text)]">
          <Spinner size={12} className="flex-none text-[var(--soromi-amber-text)]" />
          Approve it in your browser{step.code ? ', if it shows this code:' : '.'}
          <button type="button" className={LINK} onClick={() => openExternal(step.url)}>
            Open the page
          </button>
        </div>
        {step.code && (
          <span
            className={cn(
              'w-fit rounded-[8px] bg-[var(--soromi-bg-hover)] px-3 py-1.5 font-semibold text-[15px] text-[var(--soromi-text)] tracking-[0.1em]',
              MONO,
            )}
          >
            {step.code}
          </span>
        )}
      </div>
    )
  }
  // An install that failed has nothing left to say once it is there, however it got there.
  if (step?.state === 'failed' && !(step.action === 'install' && there)) {
    return (
      <p role="alert" className="m-0 text-[12.5px] text-[var(--soromi-danger)] leading-[1.5]">
        {step.message}
      </p>
    )
  }
  return null
}
