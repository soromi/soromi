import { ExternalLink, MessageCircleQuestion } from 'lucide-react'
import { useState } from 'react'

//Utils
import { cn } from '../lib/utils'

//Types
import type { FormField, ToolApproval } from '@soromi/protocol'

const ACCEPT =
  'cursor-pointer appearance-none rounded-lg border-none bg-[var(--soromi-accent)] px-3.5 py-1.5 font-semibold text-[12.5px] text-[var(--soromi-accent-on)] hover:opacity-90 disabled:cursor-default disabled:opacity-50'
const DECLINE =
  'cursor-pointer appearance-none rounded-lg border border-[var(--soromi-border)] bg-transparent px-3 py-1.5 font-medium text-[12.5px] text-[var(--soromi-text-dim)] hover:bg-[var(--soromi-bg-hover)]'
const FIELD =
  'h-8 w-full rounded-[8px] border border-[var(--soromi-border)] bg-[var(--soromi-bg-field)] px-2.5 text-[12.5px] text-[var(--soromi-text)] outline-none focus:border-[var(--soromi-accent)]'

/** Each field's value to start with, as text. */
function initialValues(fields: FormField[]): Record<string, string> {
  return Object.fromEntries(
    fields.map((field) => [
      field.name,
      field.default ?? (field.kind === 'boolean' ? 'false' : (field.choices[0]?.value ?? '')),
    ]),
  )
}

/**
 * An MCP server asking for input in the middle of a turn (an elicitation): what it asks, and the
 * form it wants filled in, or the page to open. The agent waits until it is answered. A plain yes
 * or no (one box to check) is answered by its buttons alone: there is no box to forget to tick.
 */
export function ServerQuestion({
  approval,
  onAccept,
  onDecline,
}: {
  approval: ToolApproval
  onAccept: (values?: Record<string, string>) => void
  onDecline: () => void
}) {
  const form = approval.form
  const fields = form?.fields ?? []
  const [values, setValues] = useState(() => initialValues(fields))
  if (!form) return null

  const lone = fields.length === 1 && fields[0]?.kind === 'boolean' ? fields[0] : null
  const missing = fields.some(
    (field) => field.required && field.kind !== 'boolean' && !values[field.name]?.trim(),
  )
  const set = (name: string, value: string) => setValues((held) => ({ ...held, [name]: value }))

  return (
    <div className="rounded-[10px] border border-[var(--soromi-warn)]/45 bg-[var(--soromi-bg-inset)] p-2.5">
      <div className="mb-1.5 flex items-center gap-1.5 text-[12.5px] text-[var(--soromi-warn)]">
        <MessageCircleQuestion className="h-3.5 w-3.5" />
        <span className="font-medium">{approval.name} asks</span>
      </div>
      {form.message && (
        <p className="m-0 mb-2 whitespace-pre-wrap text-[13px] text-[var(--soromi-text)] leading-[1.5]">
          {form.message}
        </p>
      )}

      {lone?.description && <Detail text={lone.description} />}

      {!lone && fields.length > 0 && (
        <div className="mb-1 flex flex-col gap-2.5">
          {fields.map((field) => (
            <Field
              key={field.name}
              field={field}
              value={values[field.name] ?? ''}
              onChange={(value) => set(field.name, value)}
            />
          ))}
        </div>
      )}

      {form.url && (
        // A new window's link opens in the browser, in the desktop app as in a browser tab.
        <a
          href={form.url}
          target="_blank"
          rel="noreferrer"
          className="mb-1 inline-flex items-center gap-1.5 text-[12.5px] text-[var(--soromi-accent)] no-underline hover:underline"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          Open the page, and finish there
        </a>
      )}

      <div className="mt-2 flex justify-end gap-2">
        <button type="button" onClick={onDecline} className={DECLINE}>
          Decline
        </button>
        <button
          type="button"
          disabled={missing}
          onClick={() => onAccept(lone ? { [lone.name]: 'true' } : values)}
          className={ACCEPT}
        >
          {lone ? (lone.title ?? 'Accept') : form.url ? 'Done' : 'Accept'}
        </button>
      </div>
    </div>
  )
}

/** A field's longer explanation: often what will be run, so it keeps its lines. */
function Detail({ text }: { text: string }) {
  return (
    <pre className="m-0 mb-1 max-h-[180px] overflow-auto whitespace-pre-wrap break-words rounded-[8px] border border-[var(--soromi-border)] bg-[var(--soromi-bg-terminal)] px-2.5 py-2 text-[12px] text-[var(--soromi-text-dim)] [font-family:var(--soromi-font-mono)]">
      {text}
    </pre>
  )
}

function Field({
  field,
  value,
  onChange,
}: {
  field: FormField
  value: string
  onChange: (value: string) => void
}) {
  const label = field.title ?? field.name

  if (field.kind === 'boolean') {
    return (
      <label className="flex cursor-pointer items-start gap-2 text-[12.5px] text-[var(--soromi-text)]">
        <input
          type="checkbox"
          checked={value === 'true'}
          onChange={(event) => onChange(event.target.checked ? 'true' : 'false')}
          className="mt-0.5 accent-[var(--soromi-accent)]"
        />
        <span className="flex flex-col gap-0.5">
          {label}
          {field.description && (
            <span className="text-[12px] text-[var(--soromi-text-faint)]">{field.description}</span>
          )}
        </span>
      </label>
    )
  }

  return (
    <div className="flex flex-col gap-1">
      <span className="text-[12px] text-[var(--soromi-text-dim)]">
        {label}
        {field.required && <span className="text-[var(--soromi-warn)]"> *</span>}
      </span>
      {field.kind === 'choice' ? (
        <select
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className={cn(FIELD, 'cursor-pointer')}
        >
          {field.choices.map((choice) => (
            <option key={choice.value} value={choice.value}>
              {choice.label}
            </option>
          ))}
        </select>
      ) : (
        <input
          type={field.kind === 'text' ? 'text' : 'number'}
          step={field.kind === 'integer' ? 1 : 'any'}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className={FIELD}
        />
      )}
      {field.description && (
        <span className="text-[11.5px] text-[var(--soromi-text-faint)]">{field.description}</span>
      )}
    </div>
  )
}
