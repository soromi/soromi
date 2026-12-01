import { useEffect, useMemo, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'

//Packages
import {
  runningFor,
  runningSessions,
  sessionLabel,
  useClientStore,
  useTransport,
} from '@soromi/client'

//Store
import { useAppStore } from '@/stores/app-store'

/** The status-bar popup trigger (as the devices widget's). */
const TRIGGER =
  'flex cursor-pointer appearance-none items-center gap-[7px] rounded-lg border-none bg-transparent px-[9px] py-[5px] font-medium text-[var(--soromi-text-dim)] text-xs transition-colors hover:bg-[var(--soromi-bg-hover)] data-[open=true]:bg-[var(--soromi-bg-hover)]'

/** The time in Unix seconds, ticking every second while `on`, for the running times. */
function useSecondClock(on: boolean): number {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000))
  useEffect(() => {
    if (!on) return
    setNow(Math.floor(Date.now() / 1000))
    const timer = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000)
    return () => clearInterval(timer)
  }, [on])
  return now
}

/**
 * What is running, across every workspace, in the status bar: a count, and behind it a list of the
 * sessions at work with how long each has been, to open one or stop it. A chat's turn can be
 * interrupted from here; a terminal is only opened (its agent is stopped from the terminal
 * itself). Hidden while nothing runs.
 */
export function RunningWidget() {
  const transport = useTransport()
  const workspaces = useClientStore((s) => s.workspaces)
  const { select, selectSession } = useAppStore(
    useShallow((s) => ({ select: s.select, selectSession: s.selectSession })),
  )
  const [open, setOpen] = useState(false)
  const now = useSecondClock(open)
  const running = useMemo(() => runningSessions(workspaces), [workspaces])

  // Closes by itself once the last one finishes.
  useEffect(() => {
    if (running.length === 0) setOpen(false)
  }, [running.length])
  if (running.length === 0) return null

  return (
    <div className="relative">
      <button
        type="button"
        className={TRIGGER}
        data-open={open}
        onClick={() => setOpen((o) => !o)}
        title="What is running now"
      >
        <span className="h-[7px] w-[7px] rounded-full bg-[var(--soromi-amber)] motion-safe:animate-status-pulse" />
        <span>
          <span className="font-semibold text-[var(--soromi-text)]">{running.length}</span> running
        </span>
      </button>

      {open && (
        <>
          {/* biome-ignore lint/a11y/noStaticElementInteractions: a click-away backdrop; Escape and the trigger close it too. */}
          {/* biome-ignore lint/a11y/useKeyWithClickEvents: see above. */}
          <div className="fixed inset-0 z-[60]" onClick={() => setOpen(false)} />
          <div className="absolute bottom-10 left-0 z-[61] w-[340px] rounded-[14px] border border-[var(--soromi-border)] bg-[var(--soromi-bg-rail)] p-2 [box-shadow:var(--soromi-shadow-float)]">
            <div className="flex items-center justify-between px-2 pt-1.5 pb-2">
              <span className="font-semibold text-[13px] text-[var(--soromi-text)]">
                Running now
              </span>
              <span className="text-[11px] text-[var(--soromi-text-faint)]">
                across all workspaces
              </span>
            </div>
            {running.map(({ workspace, session }) => {
              const peers = workspaces.find((w) => w.name === workspace)?.sessions ?? [session]
              const since = session.updated != null ? runningFor(session.updated, now) : null
              return (
                <div
                  key={session.id}
                  className="flex items-center gap-2.5 rounded-[8px] px-2 py-2 hover:bg-[var(--soromi-bg-hover)]"
                >
                  <span className="h-1.5 w-1.5 flex-none rounded-full bg-[var(--soromi-amber)] motion-safe:animate-status-pulse" />
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false)
                      select(workspace)
                      selectSession(workspace, session.id)
                    }}
                    className="min-w-0 flex-1 cursor-pointer appearance-none border-none bg-transparent p-0 text-left leading-[1.35]"
                  >
                    <span className="block truncate text-[13px] text-[var(--soromi-text)]">
                      {sessionLabel(session, peers)}
                    </span>
                    <span className="block text-[11px] text-[var(--soromi-text-faint)] tabular-nums">
                      {workspace}
                      {since ? ` · ${since}` : ''}
                    </span>
                  </button>
                  {session.mode === 'chat' ? (
                    <button
                      type="button"
                      onClick={() =>
                        transport.send({ type: 'chat-interrupt', session: session.id })
                      }
                      className="flex-none cursor-pointer appearance-none rounded-[6px] border border-[var(--soromi-border)] bg-transparent px-2.5 py-1 font-[inherit] text-[11.5px] text-[var(--soromi-text-dim)] hover:border-[var(--soromi-danger)] hover:text-[var(--soromi-danger)]"
                    >
                      Stop
                    </button>
                  ) : (
                    <span className="flex-none text-[11px] text-[var(--soromi-text-faint)]">
                      terminal
                    </span>
                  )}
                </div>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
