import { type ReactNode, useEffect, useState } from 'react'

//Packages
import {
  type ArgDraft,
  type IntegrationDraft,
  type ValueDraft,
  agentLabel,
  draftOf,
  draftProblem,
  editOf,
  integrationCanLogin,
  integrationDetail,
  integrationStatusLabel,
  useClientStore,
  workspacesUsing,
} from '@soromi/client'
import { Dialog, DialogContent, DialogTitle, ProviderIcon, Spinner, cn } from '@soromi/ui'

//Utils
import { openExternal } from '@/lib/host'

//Icons
import CloseSvg from '@/assets/icons/close.svg?react'

//Components
import { IntegrationTile } from './integration-tile'
import { Badge, ErrorNote, SETTINGS_BUTTON, SETTINGS_PRIMARY } from './layout'

//Types
import type { Integration, IntegrationEdit, ShownValue } from '@soromi/protocol'

const CONNECTORS_URL = 'https://claude.ai/settings/connectors'
const MONO = '[font-family:var(--soromi-font-mono)]'
const FIELD =
  'h-8 w-full rounded-[8px] border border-[var(--soromi-border)] bg-[var(--soromi-bg-field)] px-2.5 text-[12.5px] text-[var(--soromi-text)] outline-none transition-colors placeholder:text-[var(--soromi-text-ghost)] focus:border-[var(--soromi-accent)] read-only:text-[var(--soromi-text-faint)] [font-family:var(--soromi-font-mono)]'
const LABEL = 'mb-1.5 block text-[12px] text-[var(--soromi-text-dim)]'
const LINK =
  'self-start cursor-pointer appearance-none border-none bg-transparent px-0.5 text-[12px] text-[var(--soromi-text-dim)] hover:text-[var(--soromi-text)]'

/** Why one of these is only shown here, and where it is changed. */
const ELSEWHERE: Record<Integration['scope'], string | null> = {
  account: null,
  project: 'It belongs to a project, so it is changed in the file above.',
  connector: 'It comes with the claude.ai account, and is changed there.',
  plugin: 'It comes with a plugin, and is changed where that is.',
}

/**
 * One integration in full: where it is from, how it is reached and what it offers, with its
 * secrets masked. One of the account's own can be edited in place; what is left as it was, and
 * everything Soromi knows nothing of, stays as it is in the agent's file.
 */
export function IntegrationDetails({
  item,
  login,
  saving = false,
  saveError,
  onSave,
  onSaveSeen,
  onSignIn,
  onRemove,
  onClose,
}: {
  item: Integration
  /** The account and agent it is connected to; absent, with what changes it, for one only shown. */
  login?: { agent: string; account: string }
  /** An edit was sent and has not been answered. */
  saving?: boolean
  saveError?: string
  onSave?: (edit: IntegrationEdit, revision: string) => void
  /** Forgets how the last save went, once the person goes on editing. */
  onSaveSeen?: () => void
  onSignIn?: () => void
  onRemove?: () => void
  onClose: () => void
}) {
  // The entry as it was when the edit began: a save is refused when it changed meanwhile.
  const [editing, setEditing] = useState<{ item: Integration; draft: IntegrationDraft } | null>(
    null,
  )
  const [sent, setSent] = useState(false)
  useEffect(() => {
    if (sent && !saving) {
      setSent(false)
      if (!saveError) setEditing(null)
    }
  }, [sent, saving, saveError])

  const badge = integrationStatusLabel(item)
  const own = item.scope === 'account' && login !== undefined
  const workspaces = useClientStore((s) => s.workspaces)
  const used = login ? workspacesUsing(workspaces, login.account, login.agent) : []
  const problem = editing ? draftProblem(editing.item, editing.draft) : null
  const edit = editing && !problem ? editOf(editing.item, editing.draft) : null
  const patch = (change: Partial<IntegrationDraft>) => {
    // What was sent is being saved: it is not changed under that.
    if (saving) return
    onSaveSeen?.()
    setEditing((now) => now && { ...now, draft: { ...now.draft, ...change } })
  }
  const save = () => {
    if (!editing || !edit) return
    onSave?.(edit, editing.item.revision)
    setSent(true)
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        aria-describedby={undefined}
        className="flex max-h-[88vh] w-[580px] max-w-[94vw] flex-col gap-0 overflow-hidden p-0"
      >
        <div className="flex items-center gap-3.5 px-5 pt-5 pr-12 pb-4">
          <IntegrationTile item={item} size={40} />
          <div className="min-w-0 leading-[1.4]">
            <DialogTitle className="truncate font-semibold text-[16px] text-[var(--soromi-text)]">
              {login ? `${item.name} in ${login.account}` : item.name}
            </DialogTitle>
            <div className="mt-0.5 flex items-center gap-2 text-[12.5px] text-[var(--soromi-text-muted)]">
              {login && (
                <>
                  <ProviderIcon provider={login.agent} size={13} />
                  {agentLabel(login.agent)}
                  <span aria-hidden>·</span>
                </>
              )}
              {integrationDetail(item)}
              {badge && <Badge {...badge} />}
            </div>
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 pb-5">
          {editing ? (
            <EditFields item={editing.item} draft={editing.draft} onChange={patch} />
          ) : (
            <Shown item={item} used={login && used} />
          )}
          {saveError && <ErrorNote>{saveError}</ErrorNote>}
        </div>

        <div className="flex items-center justify-between gap-3 border-[var(--soromi-border)] border-t px-5 py-3.5">
          {own && !editing ? (
            <button
              type="button"
              onClick={onRemove}
              className="cursor-pointer appearance-none border-none bg-transparent p-0 text-[13px] text-[var(--soromi-danger)] hover:underline hover:underline-offset-2"
            >
              Disconnect
            </button>
          ) : (
            <span className="min-w-0 text-[12px] text-[var(--soromi-text-muted)]">
              {editing ? problem : ELSEWHERE[item.scope]}
            </span>
          )}
          <div className="flex flex-none items-center gap-2">
            {editing ? (
              <>
                <button
                  type="button"
                  className={SETTINGS_BUTTON}
                  onClick={() => {
                    onSaveSeen?.()
                    setEditing(null)
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className={SETTINGS_PRIMARY}
                  disabled={!edit || saving}
                  onClick={save}
                >
                  {saving && <Spinner size={12} className="text-current" />}
                  Save
                </button>
              </>
            ) : own ? (
              <>
                {integrationCanLogin(item) && (
                  <button type="button" className={SETTINGS_BUTTON} onClick={onSignIn}>
                    Sign in
                  </button>
                )}
                <button
                  type="button"
                  className={SETTINGS_BUTTON}
                  onClick={() => setEditing({ item, draft: draftOf(item) })}
                >
                  Edit
                </button>
                <button type="button" className={SETTINGS_PRIMARY} onClick={onClose}>
                  Done
                </button>
              </>
            ) : (
              item.scope === 'connector' && (
                <button
                  type="button"
                  className={SETTINGS_BUTTON}
                  onClick={() => openExternal(CONNECTORS_URL)}
                >
                  Open claude.ai
                </button>
              )
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** The integration as it stands. */
function Shown({ item, used }: { item: Integration; used?: string[] }) {
  return (
    <>
      {item.error && <ErrorNote>{item.error}</ErrorNote>}
      <dl className="m-0 flex flex-col gap-3">
        {item.project && <Line label="Project">{item.project}</Line>}
        {item.source && <Line label="Saved in">{item.source}</Line>}
        {used && (
          <Line label="Used in">
            {used.length > 0 ? used.join(', ') : 'No workspace uses this yet'}
          </Line>
        )}
        {item.url && (
          <Line label="Address">
            <Masked value={item.url} />
          </Line>
        )}
        {item.command && (
          <Line label="Command">
            {item.command}
            {item.args.map((arg, at) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: an argument is its place.
              <span key={at}>
                {' '}
                <Masked value={arg} />
              </span>
            ))}
          </Line>
        )}
        {item.headers.length > 0 && <Names label="Headers" names={item.headers} />}
        {item.env.length > 0 && <Names label="Variables" names={item.env} />}
        {item.extras.length > 0 && <Line label="Other settings">{item.extras.join(', ')}</Line>}
        {item.offIn.length > 0 && <Line label="Off in">{item.offIn.join(', ')}</Line>}
        <Line label="Tools">
          {item.tools?.length ? (
            <span className="flex max-h-[190px] flex-wrap gap-1 overflow-y-auto">
              {item.tools.map((tool) => (
                <span
                  key={tool}
                  className="rounded-[6px] bg-[var(--soromi-bg-hover)] px-1.5 py-px text-[11.5px] text-[var(--soromi-text-dim)]"
                >
                  {tool}
                </span>
              ))}
            </span>
          ) : (
            <span className="text-[var(--soromi-text-faint)] [font-family:inherit]">
              Known once a chat has connected to it.
            </span>
          )}
        </Line>
      </dl>
    </>
  )
}

function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-4">
      <dt className="w-[104px] flex-none text-[12.5px] text-[var(--soromi-text-faint)]">{label}</dt>
      <dd
        className={cn(
          'm-0 min-w-0 flex-1 break-words text-[12px] text-[var(--soromi-text)] leading-[1.6]',
          MONO,
        )}
      >
        {children}
      </dd>
    </div>
  )
}

function Names({ label, names }: { label: string; names: string[] }) {
  return (
    <Line label={label}>
      {names.map((name) => (
        <span key={name} className="block">
          {name} <span className="text-[var(--soromi-text-ghost)]">••••</span>
        </span>
      ))}
    </Line>
  )
}

function Masked({ value }: { value: ShownValue }) {
  return (
    <span title={value.hidden ? 'Its secret part is not shown' : undefined}>{value.value}</span>
  )
}

/** The parts of it that can be changed. */
function EditFields({
  item,
  draft,
  onChange,
}: {
  item: Integration
  draft: IntegrationDraft
  onChange: (change: Partial<IntegrationDraft>) => void
}) {
  if (item.transport !== 'stdio') {
    return (
      <>
        <div>
          <label htmlFor="ie-url" className={LABEL}>
            Address
          </label>
          <input
            id="ie-url"
            className={FIELD}
            value={draft.url}
            onChange={(e) => onChange({ url: e.target.value })}
            placeholder={item.url?.hidden ? `${item.url.value} (leave blank to keep)` : undefined}
            spellCheck={false}
          />
          <p className="m-0 mt-1.5 text-[11.5px] text-[var(--soromi-text-faint)]">
            After changing the address or headers, you may have to sign in again.
          </p>
        </div>
        <Values
          label="Headers"
          namePlaceholder="X-Api-Key"
          rows={draft.headers}
          onChange={(headers) => onChange({ headers })}
        />
      </>
    )
  }
  const setArg = (at: number, value: string) =>
    onChange({ args: draft.args.map((arg, i) => (i === at ? { ...arg, value } : arg)) })
  const blank: ArgDraft = { hidden: false, was: '', value: '' }
  return (
    <>
      <div>
        <label htmlFor="ie-command" className={LABEL}>
          Command
        </label>
        <input
          id="ie-command"
          className={FIELD}
          value={draft.command}
          onChange={(e) => onChange({ command: e.target.value })}
          spellCheck={false}
        />
      </div>
      <div>
        <span className={LABEL}>Arguments, one to a line</span>
        <div className="flex flex-col gap-1.5">
          {draft.args.map((arg, at) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: an argument is its place.
            <div key={at} className="flex items-center gap-1.5">
              <input
                className={FIELD}
                aria-label={`Argument ${at + 1}`}
                value={arg.value}
                type={arg.hidden ? 'password' : 'text'}
                onChange={(e) => setArg(at, e.target.value)}
                placeholder={arg.hidden ? `${arg.was} (leave blank to keep)` : undefined}
                spellCheck={false}
              />
              <RemoveRow
                label={`Remove argument ${at + 1}`}
                onClick={() => onChange({ args: draft.args.filter((_, i) => i !== at) })}
              />
            </div>
          ))}
          <button
            type="button"
            className={LINK}
            onClick={() => onChange({ args: [...draft.args, blank] })}
          >
            + Add
          </button>
        </div>
      </div>
      <Values
        label="Variables"
        namePlaceholder="API_KEY"
        rows={draft.env}
        onChange={(env) => onChange({ env })}
      />
    </>
  )
}

/** Headers or variables: the ones it has by name, their values kept unless typed over. */
function Values({
  label,
  namePlaceholder,
  rows,
  onChange,
}: {
  label: string
  namePlaceholder: string
  rows: ValueDraft[]
  onChange: (rows: ValueDraft[]) => void
}) {
  const set = (at: number, change: Partial<ValueDraft>) =>
    onChange(rows.map((row, i) => (i === at ? { ...row, ...change } : row)))
  return (
    <div>
      <span className={LABEL}>{label}</span>
      <div className="flex flex-col gap-1.5">
        {rows.map((row, at) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: positional rows.
          <div key={at} className="flex items-center gap-1.5">
            <input
              className={cn(FIELD, 'w-[40%]')}
              aria-label="Name"
              value={row.name}
              readOnly={row.kept}
              onChange={(e) => set(at, { name: e.target.value })}
              placeholder={namePlaceholder}
              spellCheck={false}
            />
            <input
              className={cn(FIELD, 'flex-1')}
              aria-label={`Value of ${row.name || 'the new one'}`}
              type="password"
              value={row.value}
              onChange={(e) => set(at, { value: e.target.value })}
              placeholder={row.kept ? '•••• (leave blank to keep)' : 'value'}
            />
            <RemoveRow
              label={`Remove ${row.name || 'row'}`}
              onClick={() => onChange(rows.filter((_, i) => i !== at))}
            />
          </div>
        ))}
        <button
          type="button"
          className={LINK}
          onClick={() => onChange([...rows, { name: '', kept: false, value: '' }])}
        >
          + Add
        </button>
      </div>
    </div>
  )
}

function RemoveRow({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="flex h-7 w-7 flex-none cursor-pointer appearance-none items-center justify-center rounded-[7px] border-none bg-transparent text-[var(--soromi-text-faint)] hover:bg-[var(--soromi-bg-hover)] hover:text-[var(--soromi-text)]"
    >
      <CloseSvg width={11} height={11} />
    </button>
  )
}
