import { useEffect, useMemo, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'

//Packages
import { needsYou, sessionAge, sessionLabel, useClientStore, workspaceColor } from '@soromi/client'
import { CALM_FIELD, DotField } from '@soromi/ui'

//Store
import { useAppStore } from '@/stores/app-store'

//Components
import { AGENT_STATE, Dot, WorkspaceChip } from './shared'

/**
 * "Needs you": the sessions across every workspace that want the person, in a card above the
 * workspace's own list: stuck, waiting for an answer, or finished since this window last had them
 * in view. Hidden when there are none. A row opens its session; "Clear" counts the finished ones
 * as seen (the others are real states, cleared by answering them).
 */
export function NeedsYouCard({ now }: { now: number }) {
  const workspaces = useClientStore((s) => s.workspaces)
  const { seen, current, select, selectSession, markSeen } = useAppStore(
    useShallow((s) => ({
      seen: s.seen,
      current: s.active ? s.activeSession[s.active] : undefined,
      select: s.select,
      selectSession: s.selectSession,
      markSeen: s.markSeen,
    })),
  )
  const items = useMemo(() => needsYou(workspaces, seen, current), [workspaces, seen, current])
  // Cleared by hand: the card gives way to a brief "all clear" before it goes.
  const [cleared, setCleared] = useState(false)
  useEffect(() => {
    if (!cleared) return
    const timer = setTimeout(() => setCleared(false), 2600)
    return () => clearTimeout(timer)
  }, [cleared])
  if (items.length === 0) {
    if (!cleared) return null
    return (
      <output className="relative mx-2.5 mt-2 mb-1.5 flex h-[58px] flex-none items-center justify-center overflow-hidden rounded-[10px] border border-[color-mix(in_srgb,var(--soromi-accent)_22%,transparent)]">
        <div aria-hidden="true" className="absolute inset-0">
          <DotField color="var(--soromi-accent)" {...CALM_FIELD} />
        </div>
        <span className="relative rounded-[20px] bg-[var(--soromi-bg-shell)] px-2.5 py-[3px] text-[12.5px] text-[var(--soromi-text)]">
          All clear
        </span>
      </output>
    )
  }
  const finished = items.filter((item) => item.status === 'done')

  return (
    <div className="mx-2.5 mt-2 mb-1.5 flex-none rounded-[10px] border border-[color-mix(in_srgb,var(--soromi-accent)_22%,transparent)] bg-[color-mix(in_srgb,var(--soromi-accent)_9%,transparent)] px-1.5 pt-2 pb-1.5">
      <div className="flex items-center justify-between px-1.5 pb-1.5">
        <span className="font-semibold text-[10.5px] text-[var(--soromi-accent)] uppercase tracking-[0.09em]">
          Needs you · {items.length}
        </span>
        {finished.length > 0 && (
          <button
            type="button"
            title="Count the finished ones as seen"
            onClick={() => {
              markSeen(finished.map((item) => item.session))
              if (finished.length === items.length) setCleared(true)
            }}
            className="cursor-pointer appearance-none rounded-[5px] border-none bg-transparent px-1.5 py-0.5 text-[11px] text-[var(--soromi-text-faint)] hover:text-[var(--soromi-text)]"
          >
            Clear
          </button>
        )}
      </div>
      <div className="flex max-h-[180px] flex-col gap-px overflow-y-auto">
        {items.map(({ workspace, session, status }) => {
          const state = AGENT_STATE[status]
          const home = workspaces.find((w) => w.name === workspace)
          const peers = home?.sessions ?? [session]
          const why =
            status === 'done' && session.updated != null
              ? `Finished · ${sessionAge(session.updated, now)}`
              : state.label
          return (
            <button
              type="button"
              key={session.id}
              onClick={() => {
                select(workspace)
                selectSession(workspace, session.id)
              }}
              className="flex w-full cursor-pointer appearance-none items-center gap-[9px] rounded-[7px] border-none bg-transparent px-2 py-[7px] text-left hover:bg-[color-mix(in_srgb,var(--soromi-accent)_12%,transparent)]"
            >
              <Dot color={state.dot} pulse={state.pulse} size={6} />
              <span className="min-w-0 flex-1 leading-[1.3]">
                <span className="block truncate text-[12.5px] text-[var(--soromi-text)]">
                  {sessionLabel(session, peers)}
                </span>
                <span className="block text-[10.5px]" style={{ color: state.text }}>
                  {why}
                </span>
              </span>
              <WorkspaceChip name={workspace} color={workspaceColor(workspace, home?.color)} />
            </button>
          )
        })}
      </div>
    </div>
  )
}
