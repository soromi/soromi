import { memo, useState } from 'react'

//Packages
import { runningAgents, sessionAge } from '@soromi/client'
import { cn } from '@soromi/ui'

//Store
import { useAppStore } from '@/stores/app-store'

//Components
import { AGENT_STATE, CloseGlyph, Dot, PinGlyph } from './shared'

//Types
import type { SessionSummary, Status, SubAgent } from '@soromi/protocol'

/**
 * What a session's second line says, and in what color: what it is doing while it works (or how
 * long it has, counted from the turn's start), why it wants the person, or when it was last at
 * work.
 */
function reason(
  session: SessionSummary,
  status: Status,
  now: number,
): { text: string; color: string } {
  const state = AGENT_STATE[status]
  switch (status) {
    case 'thinking': {
      const background = runningAgents(session)
      const text =
        session.activity ||
        (background > 0
          ? `${background} ${background === 1 ? 'agent' : 'agents'} working in the background`
          : session.updated != null
            ? `Running · ${sessionAge(session.updated, now)}`
            : 'Running…')
      return { text, color: state.text }
    }
    case 'waiting-input':
      return { text: 'Waiting for you', color: state.text }
    case 'blocked':
      return { text: 'Blocked · needs you', color: state.text }
    case 'done':
      return { text: 'Finished · needs you', color: state.text }
    default: {
      if (session.updated == null) return { text: 'Not used yet', color: state.text }
      const age = sessionAge(session.updated, now)
      return {
        text: age === 'now' ? 'Active just now' : `Last active ${age} ago`,
        color: state.text,
      }
    }
  }
}

/** The pin and ✕ at a row's right edge: small, quiet, brighter under the pointer. */
const EDGE_BUTTON =
  '-translate-y-1/2 absolute top-1/2 flex h-5 w-5 cursor-pointer appearance-none items-center justify-center rounded-[5px] border-none bg-transparent hover:bg-[var(--soromi-bg-active)] hover:text-[var(--soromi-text)]'

/**
 * One session row: its status dot, its name (double-click to rename) and a line saying what it is
 * up to. Sub-agents of a terminal session nest behind a count pill (a chat shows them above its
 * composer instead). On hover, a pin puts it at the top of the list and a ✕ closes it; a pinned
 * row keeps its pin in view, to unpin it, and offers no ✕, so it isn't closed by a stray click.
 *
 * Memoized: within a list whose status changed, only the session whose object changed re-renders
 * (`setSessionStatus` preserves the reference of the others), so the handlers are stable and take
 * the id rather than closing over the row.
 */
export const SessionRow = memo(function SessionRow({
  session,
  label,
  status,
  active,
  pinned,
  now,
  onSelect,
  onRename,
  onPin,
  onClose,
}: {
  session: SessionSummary
  label: string
  /** Its status as this window shows it (finished = a turn ended since it was last seen). */
  status: Status
  active: boolean
  pinned: boolean
  now: number
  onSelect: (id: string) => void
  onRename: (id: string, title: string) => void
  onPin: (id: string, pinned: boolean) => void
  onClose: (id: string) => void
}) {
  const state = AGENT_STATE[status]
  const line = reason(session, status, now)
  const subagents = session.mode === 'chat' ? [] : (session.subagents ?? [])
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')

  const startEdit = () => {
    setDraft(session.title ?? '')
    setEditing(true)
  }
  const commit = () => {
    setEditing(false)
    onRename(session.id, draft.trim())
  }

  return (
    <div>
      <div
        className={cn(
          'group/row relative flex items-center gap-[10px] rounded-[8px] py-[7px] pl-[9px] transition-[background-color,box-shadow]',
          pinned ? 'pr-[30px]' : 'pr-[52px]',
          active
            ? 'bg-[var(--soromi-bg-selected)] [box-shadow:var(--soromi-shadow-selected)]'
            : 'hover:bg-[var(--soromi-bg-hover)]',
        )}
      >
        {editing ? (
          <input
            // biome-ignore lint/a11y/noAutofocus: focus the field the user just opened to rename.
            autoFocus
            className="w-full rounded border border-[var(--soromi-border)] bg-[var(--soromi-bg-terminal)] px-1.5 py-1 font-[inherit] text-[12px] text-[var(--soromi-text)] focus:border-[var(--soromi-accent)] focus:outline-none"
            value={draft}
            placeholder={session.topic ?? session.account}
            onChange={(e) => setDraft(e.currentTarget.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                commit()
              } else if (e.key === 'Escape') {
                setEditing(false)
              }
            }}
          />
        ) : (
          <>
            <button
              type="button"
              onClick={() => onSelect(session.id)}
              onDoubleClick={startEdit}
              title="Double-click to rename"
              className="flex min-w-0 flex-1 cursor-pointer appearance-none items-center gap-[10px] border-none bg-transparent p-0 text-left"
            >
              <Dot color={state.dot} pulse={state.pulse} size={6} title={state.label} />
              <span className="min-w-0 flex-1 leading-[1.35]">
                <span
                  className={cn(
                    'block truncate text-[13px]',
                    active ? 'text-[var(--soromi-text)]' : 'text-[var(--soromi-text-dim)]',
                  )}
                >
                  {label}
                </span>
                <span className="block truncate text-[11px]" style={{ color: line.color }}>
                  {line.text}
                </span>
              </span>
            </button>
            {subagents.length > 0 && (
              <button
                type="button"
                onClick={() => setOpen((o) => !o)}
                title={open ? 'Hide sub-agents' : 'Show sub-agents'}
                className="inline-flex flex-none cursor-pointer appearance-none items-center gap-[3px] rounded-full border-none bg-[var(--soromi-bg-hover)] px-1.5 py-0.5 font-semibold text-[10px] text-[var(--soromi-text-muted)] hover:bg-[var(--soromi-bg-active)] hover:text-[var(--soromi-text)]"
              >
                {subagents.length}
                <svg
                  width="9"
                  height="9"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className={cn('transition-transform', open && 'rotate-180')}
                  aria-hidden="true"
                >
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </button>
            )}
            <button
              type="button"
              onClick={() => onPin(session.id, !pinned)}
              title={pinned ? 'Unpin' : 'Pin to top'}
              aria-label={pinned ? 'Unpin' : 'Pin to top'}
              aria-pressed={pinned}
              className={cn(
                EDGE_BUTTON,
                pinned
                  ? 'right-1.5 text-[var(--soromi-text-faint)]'
                  : 'right-7 text-[var(--soromi-text-ghost)] opacity-0 transition-opacity focus-visible:opacity-100 group-hover/row:opacity-100',
              )}
            >
              <PinGlyph size={12} filled={pinned} />
            </button>
            {!pinned && (
              <button
                type="button"
                onClick={() => onClose(session.id)}
                title="Close session"
                aria-label="Close session"
                className={cn(
                  EDGE_BUTTON,
                  'right-1.5 text-[var(--soromi-text-ghost)] opacity-0 transition-opacity focus-visible:opacity-100 group-hover/row:opacity-100',
                )}
              >
                <CloseGlyph size={11} />
              </button>
            )}
          </>
        )}
      </div>

      {open && <SubAgentList sessionId={session.id} subagents={subagents} />}
    </div>
  )
})

/** The sub-agents a session spawned, nested behind a connector rule; the dot is each one's live
 * status. */
function SubAgentList({ sessionId, subagents }: { sessionId: string; subagents: SubAgent[] }) {
  const openAgent = useAppStore((s) => s.openAgent)
  return (
    <div className="mt-px mb-1 ml-[15px] flex flex-col gap-px border-[var(--soromi-bg-active)] border-l pl-[11px]">
      {subagents.map((sub, index) => {
        const st = AGENT_STATE[sub.status]
        const id = sub.id
        return (
          <button
            type="button"
            // biome-ignore lint/suspicious/noArrayIndexKey: positional; same-named sub-agents can repeat.
            key={`${sessionId}:${sub.name}:${index}`}
            disabled={!id}
            onClick={() => id && openAgent(sessionId, id, sub.name)}
            title={id ? 'Show what this agent is doing' : undefined}
            className={cn(
              'flex appearance-none items-center gap-2 rounded-[6px] border-none bg-transparent px-[7px] py-1 text-left hover:bg-[var(--soromi-bg-hover)]',
              id ? 'cursor-pointer' : 'cursor-default',
            )}
          >
            <Dot color={st.dot} pulse={st.pulse} size={5} />
            <span className="min-w-0 flex-1 truncate text-[11px] text-[var(--soromi-text-muted)]">
              {sub.name}
            </span>
          </button>
        )
      })}
    </div>
  )
}
