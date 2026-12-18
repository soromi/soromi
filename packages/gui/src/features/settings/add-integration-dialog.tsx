import { useEffect, useMemo, useState } from 'react'

//Packages
import {
  EMPTY_INTEGRATION_FORM,
  type IntegrationForm,
  type KeyValue,
  formProblem,
  integrationNameFix,
  parseIntegrationJson,
  specFromForm,
  transportsFor,
} from '@soromi/client'
import { Dialog, DialogContent, DialogTitle, cn } from '@soromi/ui'

//Icons
import CloseSvg from '@/assets/icons/close.svg?react'

//Components
import { SETTINGS_BUTTON, SETTINGS_PRIMARY } from './layout'

//Types
import type { IntegrationSpec, IntegrationTransport } from '@soromi/protocol'

type Mode = 'form' | 'json'

const MODES: { id: Mode; label: string }[] = [
  { id: 'form', label: 'Fill in a form' },
  { id: 'json', label: 'Paste JSON' },
]
const TRANSPORT_LABELS: Record<IntegrationTransport, string> = {
  http: 'Remote (HTTP)',
  sse: 'Remote (SSE)',
  stdio: 'Local command',
}
const AUTHS: { id: IntegrationForm['auth']; label: string }[] = [
  { id: 'oauth', label: 'Sign in' },
  { id: 'token', label: 'Token' },
  { id: 'none', label: 'None' },
]

const FIELD =
  'h-8 w-full rounded-[8px] border border-[var(--soromi-border)] bg-[var(--soromi-bg-field)] px-2.5 text-[12.5px] text-[var(--soromi-text)] outline-none transition-colors placeholder:text-[var(--soromi-text-ghost)] focus:border-[var(--soromi-accent)]'
const LABEL = 'mb-1.5 block text-[12px] text-[var(--soromi-text-dim)]'
const MONO = '[font-family:var(--soromi-font-mono)]'

/** Whether a form signs in in the browser once added (a remote server with OAuth). */
const signsIn = (form: IntegrationForm) => form.transport !== 'stdio' && form.auth === 'oauth'

/**
 * Adds an integration of the person's own: from a form, or a server config pasted from its docs. It
 * starts in one account, and is connected to more from its page. A remote one that signs in gets
 * its sign-in started right after it is added.
 */
export function AddIntegrationDialog({
  open,
  onOpenChange,
  agent,
  existing,
  onAdd,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  agent: string
  /** The names already there, so the form says it replaces one. */
  existing: string[]
  onAdd: (name: string, spec: IntegrationSpec, signIn: boolean) => void
}) {
  const [mode, setMode] = useState<Mode>('form')
  const [form, setForm] = useState<IntegrationForm>(EMPTY_INTEGRATION_FORM)
  const [json, setJson] = useState('')
  const [jsonName, setJsonName] = useState('')
  // Each opening starts over.
  useEffect(() => {
    if (open) {
      setMode('form')
      setForm(EMPTY_INTEGRATION_FORM)
      setJson('')
      setJsonName('')
    }
  }, [open])

  const parsed = useMemo(
    () => (json.trim() ? parseIntegrationJson(json, jsonName) : null),
    [json, jsonName],
  )
  const current = mode === 'form' ? form : null
  const problem = current ? formProblem(agent, current) : null
  // Said in the footer once something is filled in, not only on hovering the button; a name the
  // agents refuse comes with one they take.
  const touched =
    current !== null && JSON.stringify(current) !== JSON.stringify(EMPTY_INTEGRATION_FORM)
  const nameFix = current ? integrationNameFix(current.name) : null
  const ready =
    mode === 'json' ? parsed !== null && 'entries' in parsed : current !== null && problem === null
  const names =
    mode === 'json'
      ? parsed && 'entries' in parsed
        ? parsed.entries.map((entry) => entry.name)
        : []
      : current
        ? [current.name.trim()]
        : []
  const replaces = names.find((name) => existing.includes(name))

  const submit = () => {
    if (!ready) return
    if (current) {
      onAdd(current.name.trim(), specFromForm(current), signsIn(current))
    } else if (parsed && 'entries' in parsed) {
      for (const entry of parsed.entries) onAdd(entry.name, entry.spec, false)
    }
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[88vh] w-[580px] max-w-[94vw] flex-col gap-0 overflow-hidden p-0">
        <div className="flex flex-col gap-3.5 px-5 pt-5 pb-3">
          <DialogTitle className="pr-8 font-semibold text-[16px] text-[var(--soromi-text)]">
            Add a custom integration
          </DialogTitle>
          <Pills options={MODES} value={mode} onPick={setMode} />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-1 pb-5">
          {mode === 'form' && <CustomForm agent={agent} form={form} onChange={setForm} />}
          {mode === 'json' && (
            <JsonStep
              json={json}
              name={jsonName}
              parsed={parsed}
              onJson={setJson}
              onName={setJsonName}
            />
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-[var(--soromi-border)] border-t px-5 py-3.5">
          <span className="min-w-0 text-[12px] text-[var(--soromi-text-muted)]">
            {problem && touched ? (
              <span className="text-[var(--soromi-amber-text)]">
                {problem}
                {nameFix && (
                  <>
                    {' '}
                    <button
                      type="button"
                      className="cursor-pointer appearance-none border-none bg-transparent p-0 font-medium text-[var(--soromi-accent)] underline-offset-2 hover:underline"
                      onClick={() => setForm((now) => ({ ...now, name: nameFix }))}
                    >
                      Use “{nameFix}”
                    </button>
                  </>
                )}
              </span>
            ) : replaces ? (
              <span className="text-[var(--soromi-amber-text)]">Replaces "{replaces}"</span>
            ) : (
              'Starts on personal · Claude. Connect more accounts after.'
            )}
          </span>
          <div className="flex flex-none gap-2">
            <button type="button" className={SETTINGS_BUTTON} onClick={() => onOpenChange(false)}>
              Cancel
            </button>
            <button
              type="button"
              className={SETTINGS_PRIMARY}
              disabled={!ready}
              title={problem ?? undefined}
              onClick={submit}
            >
              {current && signsIn(current) ? 'Add and sign in' : 'Add'}
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** A form of the person's own: a remote server or a command, with what it needs to sign in. */
function CustomForm({
  agent,
  form,
  onChange,
}: {
  agent: string
  form: IntegrationForm
  onChange: (form: IntegrationForm) => void
}) {
  const patch = (change: Partial<IntegrationForm>) => onChange({ ...form, ...change })
  const remote = form.transport !== 'stdio'
  return (
    <div className="flex flex-col gap-4">
      <Field
        id="ai-name"
        label="Name"
        value={form.name}
        onChange={(name) => patch({ name })}
        placeholder="e.g. jira"
      />
      <div>
        <span className={LABEL}>Connection</span>
        <Pills
          options={transportsFor(agent).map((transport) => ({
            id: transport,
            label: TRANSPORT_LABELS[transport],
          }))}
          value={form.transport}
          onPick={(transport) => patch({ transport })}
        />
      </div>
      {remote ? (
        <>
          <Field
            id="ai-url"
            label="Server URL"
            value={form.url}
            onChange={(url) => patch({ url })}
            placeholder="https://mcp.example.com/mcp"
          />
          <div>
            <span className={LABEL}>Sign-in</span>
            <Pills options={AUTHS} value={form.auth} onPick={(auth) => patch({ auth })} />
          </div>
          {form.auth === 'token' && (
            <Field
              id="ai-token"
              label="Token"
              secret
              value={form.token}
              onChange={(token) => patch({ token })}
              placeholder="Sent as Authorization: Bearer …"
            />
          )}
          {form.auth === 'oauth' && (
            <p className="m-0 text-[12px] text-[var(--soromi-text-faint)]">
              You'll sign in in the browser right after adding it.
            </p>
          )}
          <KeyValueRows
            label="Headers"
            optional
            rows={form.headers}
            keyPlaceholder="X-Api-Key"
            onChange={(headers) => patch({ headers })}
          />
        </>
      ) : (
        <>
          <Field
            id="ai-cmd"
            label="Command"
            value={form.command}
            onChange={(command) => patch({ command })}
            placeholder="npx"
          />
          <Field
            id="ai-args"
            label="Arguments"
            value={form.args}
            onChange={(args) => patch({ args })}
            placeholder="-y @acme/mcp-server --stdio"
          />
          <KeyValueRows
            label="Environment variables"
            optional
            secret
            rows={form.env}
            keyPlaceholder="API_KEY"
            onChange={(env) => patch({ env })}
          />
        </>
      )}
    </div>
  )
}

/** A server config pasted from its docs, and a name for when it is a single server. */
function JsonStep({
  json,
  name,
  parsed,
  onJson,
  onName,
}: {
  json: string
  name: string
  parsed: ReturnType<typeof parseIntegrationJson> | null
  onJson: (json: string) => void
  onName: (name: string) => void
}) {
  return (
    <div className="flex flex-col gap-4">
      <div>
        <label htmlFor="ai-json" className={LABEL}>
          Paste the server config
        </label>
        <textarea
          id="ai-json"
          value={json}
          onChange={(e) => onJson(e.target.value)}
          rows={10}
          spellCheck={false}
          placeholder={
            '{\n  "mcpServers": {\n    "linear": { "type": "http", "url": "https://mcp.linear.app/mcp" }\n  }\n}'
          }
          className={cn(
            'w-full resize-y rounded-[8px] border border-[var(--soromi-border)] bg-[var(--soromi-bg-field)] px-2.5 py-2 text-[12px] text-[var(--soromi-text)] leading-[1.5] outline-none placeholder:text-[var(--soromi-text-ghost)] focus:border-[var(--soromi-accent)]',
            MONO,
          )}
        />
        <p
          className={cn(
            'm-0 mt-1.5 text-[12px]',
            parsed && 'error' in parsed
              ? 'text-[var(--soromi-danger)]'
              : 'text-[var(--soromi-text-faint)]',
          )}
        >
          {parsed === null
            ? "What a server's docs give for Claude or Codex works as it is."
            : 'error' in parsed
              ? parsed.error
              : `Found ${parsed.entries.map((entry) => entry.name).join(', ')}.`}
        </p>
      </div>
      <Field
        id="ai-json-name"
        label="Name"
        optional
        hint="For a single server pasted on its own."
        value={name}
        onChange={onName}
        placeholder="e.g. jira"
      />
    </div>
  )
}

/** One labelled text box. */
function Field({
  id,
  label,
  optional,
  secret,
  value,
  onChange,
  placeholder,
  hint,
}: {
  id: string
  label: string
  optional?: boolean
  secret?: boolean
  value: string
  onChange: (value: string) => void
  placeholder?: string
  hint?: string
}) {
  return (
    <div>
      <label htmlFor={id} className={LABEL}>
        {label}
        {optional && <span className="text-[var(--soromi-text-faint)]"> (optional)</span>}
      </label>
      <input
        id={id}
        type={secret ? 'password' : 'text'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={cn(FIELD, MONO)}
        spellCheck={false}
      />
      {hint && (
        <p className="m-0 mt-1.5 text-[11.5px] text-[var(--soromi-text-faint)] leading-[1.45]">
          {hint}
        </p>
      )}
    </div>
  )
}

/** A row of choices, one on. */
function Pills<T extends string>({
  options,
  value,
  onPick,
}: {
  options: { id: T; label: string }[]
  value: T
  onPick: (id: T) => void
}) {
  return (
    <div className="flex gap-0.5 rounded-[9px] bg-[var(--soromi-bg-hover)] p-0.5">
      {options.map((option) => {
        const on = option.id === value
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={on}
            onClick={() => onPick(option.id)}
            className={cn(
              'flex-1 cursor-pointer appearance-none rounded-[7px] border-none px-2.5 py-1.5 text-center text-[12.5px] transition-colors',
              on
                ? 'bg-[var(--soromi-bg-sidebar)] text-[var(--soromi-text)] shadow-[0_1px_2px_rgba(0,0,0,.25)]'
                : 'bg-transparent text-[var(--soromi-text-faint)] hover:text-[var(--soromi-text)]',
            )}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

/** Name and value rows (headers, environment variables), added and removed one at a time. */
function KeyValueRows({
  label,
  optional,
  secret,
  rows,
  keyPlaceholder,
  onChange,
}: {
  label: string
  optional?: boolean
  secret?: boolean
  rows: KeyValue[]
  keyPlaceholder: string
  onChange: (rows: KeyValue[]) => void
}) {
  const update = (at: number, change: Partial<KeyValue>) =>
    onChange(rows.map((row, i) => (i === at ? { ...row, ...change } : row)))
  return (
    <div>
      <span className={LABEL}>
        {label}
        {optional && <span className="text-[var(--soromi-text-faint)]"> (optional)</span>}
      </span>
      <div className="flex flex-col gap-1.5">
        {rows.map((row, at) => (
          // Rows have no identity of their own beyond their place.
          // biome-ignore lint/suspicious/noArrayIndexKey: positional rows.
          <div key={at} className="flex items-center gap-1.5">
            <input
              value={row.key}
              onChange={(e) => update(at, { key: e.target.value })}
              aria-label="Name"
              placeholder={keyPlaceholder}
              className={cn(FIELD, MONO, 'w-[40%]')}
              spellCheck={false}
            />
            <input
              value={row.value}
              type={secret ? 'password' : 'text'}
              onChange={(e) => update(at, { value: e.target.value })}
              aria-label="Value"
              placeholder="value"
              className={cn(FIELD, MONO, 'flex-1')}
              spellCheck={false}
            />
            <button
              type="button"
              onClick={() => onChange(rows.filter((_, i) => i !== at))}
              aria-label="Remove row"
              className="flex h-7 w-7 flex-none cursor-pointer appearance-none items-center justify-center rounded-[7px] border-none bg-transparent text-[var(--soromi-text-faint)] hover:bg-[var(--soromi-bg-hover)] hover:text-[var(--soromi-text)]"
            >
              <CloseSvg width={11} height={11} />
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() => onChange([...rows, { key: '', value: '' }])}
          className="self-start cursor-pointer appearance-none border-none bg-transparent px-0.5 text-[12px] text-[var(--soromi-text-dim)] hover:text-[var(--soromi-text)]"
        >
          + Add
        </button>
      </div>
    </div>
  )
}
