import { Clock, Paperclip, Pencil, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

//Components
import { TRAY_BUTTON, TRAY_GHOST_BUTTON } from './composer-tray'

//Types
import type { QueuedTurn } from '@soromi/protocol'

/** The small icon buttons at the end of a row. */
const ICON_BUTTON =
  'flex size-6 flex-none cursor-pointer appearance-none items-center justify-center rounded-md border-none bg-transparent text-[var(--soromi-text-faint)] transition-colors disabled:cursor-default disabled:opacity-50'

/** How tall the box a message is edited in grows before it scrolls, in pixels. */
const EDITOR_MAX = 160

/** A message being edited: which, what it says so far, and whether all of it is here yet. */
type Editing = { id: string; draft: string; loading: boolean; files: number }

/**
 * The messages queued, as a part of the tab over the chat composer: typed while the agent worked,
 * each goes out as the next turn once the running one ends, one at a time, in this order. The
 * daemon holds them, so every device shows the same queue. A row can be edited where it is (it
 * keeps its place and its files), sent now (it then steers the running turn, as a message sent
 * mid-turn does) or dropped. After a stop the queue is held until a turn is sent.
 */
export function QueuePanel({
  queued,
  paused,
  disabled,
  onUnqueue,
  onEdit,
  loadText,
}: {
  queued: QueuedTurn[]
  paused: boolean
  /** This viewport does not drive the session: the rows can be read, not acted on. */
  disabled: boolean
  /** Takes a message out: `send` sends it now, otherwise it is dropped. */
  onUnqueue: (id: string, send: boolean) => void
  /** Changes what a queued message says. Absent: queued messages can't be edited from here. */
  onEdit?: (id: string, text: string) => void
  /** All of a message whose row shows only its start (`cut`). */
  loadText?: (id: string) => Promise<string>
}) {
  const [editing, setEditing] = useState<Editing | null>(null)
  // A message that went out while it was being edited: what had been typed, so it isn't lost.
  const [missed, setMissed] = useState<string | null>(null)
  const gone = editing !== null && !queued.some((turn) => turn.id === editing.id)

  useEffect(() => {
    if (!gone || !editing) return
    setMissed(editing.draft)
    setEditing(null)
  }, [gone, editing])

  if (queued.length === 0 && missed === null) return null

  const startEdit = (turn: QueuedTurn) => {
    setMissed(null)
    setEditing({
      id: turn.id,
      draft: turn.text,
      loading: Boolean(turn.cut),
      files: turn.files ?? 0,
    })
    if (turn.cut && loadText) {
      loadText(turn.id)
        .then((text) =>
          setEditing((now) =>
            now?.id === turn.id && now.loading ? { ...now, draft: text, loading: false } : now,
          ),
        )
        .catch(() => setEditing((now) => (now?.id === turn.id ? null : now)))
    }
  }
  const save = () => {
    if (!editing || editing.loading) return
    const text = editing.draft.trim()
    if (!text && editing.files === 0) return
    onEdit?.(editing.id, text)
    setEditing(null)
  }

  return (
    <div className="flex flex-col py-1.5 pr-2 pl-3.5">
      {queued.length > 0 && (
        <div className="flex items-center gap-2 py-1 text-[12px] text-[var(--soromi-text-faint)]">
          <Clock className="size-3.5 flex-none" />
          <span className="truncate">
            {paused
              ? 'Queued, held after Stop: they go once your next message is answered.'
              : queued.length === 1
                ? 'Queued: sent when the agent finishes.'
                : `${queued.length} queued: sent one at a time as the agent finishes.`}
          </span>
        </div>
      )}
      {queued.map((turn) =>
        editing?.id === turn.id ? (
          <QueuedEditor
            key={turn.id}
            editing={editing}
            onChange={(draft) => setEditing((now) => (now ? { ...now, draft } : now))}
            onSave={save}
            onCancel={() => setEditing(null)}
          />
        ) : (
          <div key={turn.id} className="flex items-center gap-2 py-1">
            <span
              className="min-w-0 flex-1 truncate text-[13px] text-[var(--soromi-text)]"
              title={turn.text}
            >
              {turn.text || 'Attachments only'}
            </span>
            {turn.files ? (
              <span
                className="flex flex-none items-center gap-0.5 text-[12px] text-[var(--soromi-text-faint)] tabular-nums"
                title={`${turn.files} ${turn.files === 1 ? 'file' : 'files'} attached`}
              >
                <Paperclip className="size-3" />
                {turn.files}
              </span>
            ) : null}
            {onEdit && (
              <button
                type="button"
                disabled={disabled}
                onClick={() => startEdit(turn)}
                title="Edit it: it keeps its place in the queue and its attachments"
                aria-label="Edit queued message"
                className={`${ICON_BUTTON} hover:text-[var(--soromi-text)]`}
              >
                <Pencil className="size-3.5" />
              </button>
            )}
            <button
              type="button"
              disabled={disabled}
              onClick={() => onUnqueue(turn.id, true)}
              title="Send it now: the agent reads it as it works, without waiting for the turn to end"
              className={TRAY_BUTTON}
            >
              Send now
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onUnqueue(turn.id, false)}
              title="Remove it from the queue"
              aria-label="Remove queued message"
              className={`${ICON_BUTTON} hover:text-[var(--soromi-danger-soft)]`}
            >
              <X className="size-3.5" />
            </button>
          </div>
        ),
      )}
      {missed !== null && (
        <div className="flex items-center gap-2 py-1 text-[12px] text-[var(--soromi-amber-text)]">
          <span className="min-w-0 flex-1">
            It went out before you saved, so your edit wasn't used.
          </span>
          {missed.trim() && (
            <button
              type="button"
              className={TRAY_GHOST_BUTTON}
              onClick={() => {
                void navigator.clipboard?.writeText(missed)
                setMissed(null)
              }}
            >
              Copy my edit
            </button>
          )}
          <button
            type="button"
            className={`${ICON_BUTTON} hover:text-[var(--soromi-text)]`}
            onClick={() => setMissed(null)}
            aria-label="Dismiss"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}
    </div>
  )
}

/** A queued message being edited: Enter saves, Shift+Enter breaks the line, Escape lets it be. */
function QueuedEditor({
  editing,
  onChange,
  onSave,
  onCancel,
}: {
  editing: Editing
  onChange: (draft: string) => void
  onSave: () => void
  onCancel: () => void
}) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const empty = !editing.draft.trim() && editing.files === 0

  // As tall as what it holds, up to a point.
  // biome-ignore lint/correctness/useExhaustiveDependencies: it is sized again whenever the draft changes.
  useLayoutEffect(() => {
    const box = ref.current
    if (!box) return
    box.style.height = 'auto'
    box.style.height = `${Math.min(box.scrollHeight, EDITOR_MAX)}px`
  }, [editing.draft])

  useEffect(() => {
    if (editing.loading) return
    const box = ref.current
    box?.focus()
    box?.setSelectionRange(box.value.length, box.value.length)
  }, [editing.loading])

  return (
    <div className="my-1 flex flex-col gap-1.5 rounded-[8px] border border-[var(--soromi-accent-border)] bg-[var(--soromi-bg-field)] p-2">
      <textarea
        ref={ref}
        rows={1}
        value={editing.loading ? 'Loading the whole message…' : editing.draft}
        disabled={editing.loading}
        aria-label="Queued message"
        onChange={(event) => onChange(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault()
            onSave()
          } else if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            onCancel()
          }
        }}
        className="w-full resize-none border-none bg-transparent p-0 font-[inherit] text-[13px] text-[var(--soromi-text)] leading-[1.5] outline-none disabled:text-[var(--soromi-text-faint)]"
        style={{ maxHeight: EDITOR_MAX }}
      />
      <div className="flex items-center gap-1.5">
        <span className="min-w-0 flex-1 truncate text-[11.5px] text-[var(--soromi-text-faint)]">
          {editing.files > 0
            ? `Keeps its ${editing.files === 1 ? 'attachment' : `${editing.files} attachments`} and its place.`
            : 'Keeps its place in the queue.'}
        </span>
        <button type="button" className={TRAY_GHOST_BUTTON} onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className={TRAY_BUTTON}
          disabled={editing.loading || empty}
          onClick={onSave}
        >
          Save
        </button>
      </div>
    </div>
  )
}
