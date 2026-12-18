import { useEffect, useMemo, useRef, useState } from 'react'

//Packages
import {
  type DirectoryEntry,
  type IntegrationConnection,
  type IntegrationPreset,
  agentLabel,
  integrationCanLogin,
  integrationStatusLabel,
  joinNames,
  requirementsOf,
  useClientStore,
  workspacesUsing,
} from '@soromi/client'
import { ConfirmDialog, ProviderIcon, Spinner, Switch } from '@soromi/ui'

//Store
import { type IntegrationLoginState, useAppStore } from '@/stores/app-store'

//Utils
import { openExternal } from '@/lib/host'

//Icons
import CheckSvg from '@/assets/icons/check.svg?react'
import GearSvg from '@/assets/icons/settings.svg?react'
import PlusSvg from '@/assets/icons/plus.svg?react'

//Components
import { ConnectIntegrationDialog } from './connect-integration-dialog'
import { IntegrationDetails } from './integration-details'
import { IntegrationTile } from './integration-tile'
import {
  AccountTile,
  BackLink,
  Badge,
  ErrorNote,
  GroupLabel,
  SETTINGS_BUTTON,
  SETTINGS_ICON,
  SETTINGS_PRIMARY,
  SettingsGroup,
} from './layout'

import { RequirementList } from './requirement-list'
import { useRequirements } from './use-requirements'

//Types
import type { useIntegrations } from './use-integrations'

const CHIP =
  'max-w-full truncate rounded-[7px] bg-[var(--soromi-bg-hover)] px-2.5 py-[3px] text-[12.5px] text-[var(--soromi-text-dim)]'

const sameConnection = (a: IntegrationConnection, b: IntegrationConnection) =>
  a.agent === b.agent && a.account === b.account && a.item.id === b.item.id

/**
 * One integration: what it is, and every account it is connected to, each turned on or off, signed
 * in to and changed on its own. `entry` is absent for a known one no account has yet.
 */
export function IntegrationPage({
  entry,
  preset,
  integrations,
  problems,
  onBack,
}: {
  entry: DirectoryEntry | undefined
  preset: IntegrationPreset | undefined
  integrations: ReturnType<typeof useIntegrations>
  problems: string[]
  onBack: () => void
}) {
  const lists = useAppStore((s) => s.integrations)
  const [connecting, setConnecting] = useState(false)
  const [opened, setOpened] = useState<IntegrationConnection | null>(null)
  const [removing, setRemoving] = useState<IntegrationConnection | null>(null)

  const connections = entry?.connections ?? []
  const sample = entry?.sample
  // As it stands now, whatever it was when it was opened.
  const details = connections.find((one) => opened && sameConnection(one, opened))
  const tools = Math.max(0, ...connections.map(({ item }) => item.tools?.length ?? 0))
  const local = (sample?.transport ?? preset?.transport) === 'stdio'
  const target = sample
    ? local
      ? [sample.command, ...sample.args.map((arg) => arg.value)].join(' ')
      : (sample.url?.value ?? '')
    : local
      ? [preset?.command, ...(preset?.args ?? [])].join(' ')
      : (preset?.url ?? '')
  const name = entry?.name ?? preset?.name ?? ''
  const needs = useMemo(
    () =>
      requirementsOf(
        preset,
        (entry?.connections ?? []).map(({ item }) => item),
      ),
    [preset, entry],
  )
  const uses = useMemo(() => preset?.uses ?? [], [preset])
  const all = useMemo(() => [...needs, ...uses], [needs, uses])
  const machine = useRequirements(all)
  // What could not start for want of it may now: each that failed is asked after again.
  const ended = all.filter((id) => machine.steps[id]?.state === 'done').join()
  const before = useRef(ended)
  const { refresh } = integrations
  // biome-ignore lint/correctness/useExhaustiveDependencies: when one ends, for the connections as they are then.
  useEffect(() => {
    if (ended === before.current) return
    before.current = ended
    if (!ended) return
    for (const one of connections) if (one.item.status === 'failed') refresh(one)
  }, [ended])
  const show = (connection: IntegrationConnection | null) => {
    integrations.forgetSaved()
    setOpened(connection)
  }

  return (
    <div className="flex flex-col gap-7">
      <BackLink label="Integrations" onClick={onBack} />
      <header className="-mt-1.5 flex items-center gap-4">
        <IntegrationTile item={sample ?? { name: preset?.id ?? '' }} size={48} />
        <div className="min-w-0 flex-1">
          <h2 className="m-0 truncate font-medium text-[22px] text-[var(--soromi-text)] tracking-[-0.01em]">
            {name}
          </h2>
          <div className="mt-0.5 text-[13.5px] text-[var(--soromi-text-muted)]">
            {preset?.blurb ?? 'Custom integration'}
          </div>
        </div>
        <button type="button" className={SETTINGS_PRIMARY} onClick={() => setConnecting(true)}>
          <PlusSvg width={12} height={12} />
          {connections.length > 0 ? 'Connect another' : 'Connect'}
        </button>
      </header>
      <div className="-mt-2.5 flex flex-wrap gap-2">
        <span className={CHIP}>{local ? 'Local command' : 'Remote'}</span>
        {tools > 0 && (
          <span className={CHIP}>
            {tools} {tools === 1 ? 'tool' : 'tools'}
          </span>
        )}
        {target && (
          <span
            title={target}
            className={`${CHIP} text-[var(--soromi-text-muted)] [font-family:var(--soromi-font-mono)]`}
          >
            {target}
          </span>
        )}
      </div>
      {preset?.note && (
        <p className="-mt-2.5 m-0 text-[12.5px] text-[var(--soromi-text-muted)] leading-[1.55]">
          {preset.note}
          {preset.guide && (
            <>
              {' '}
              <button
                type="button"
                className="cursor-pointer appearance-none border-none bg-transparent p-0 text-[12.5px] text-[var(--soromi-accent)] underline-offset-2 hover:underline"
                onClick={() => preset.guide && openExternal(preset.guide.url)}
              >
                {preset.guide.label}
              </button>
            </>
          )}
        </p>
      )}
      {[...integrations.addErrors, ...problems].map((problem) => (
        <ErrorNote key={problem}>{problem}</ErrorNote>
      ))}

      {all.length > 0 && (
        <div className="flex flex-col gap-2.5">
          <GroupLabel>On this computer</GroupLabel>
          <RequirementList ids={all} uses={uses} machine={machine} />
        </div>
      )}

      <div className="flex flex-col gap-2.5">
        <GroupLabel>
          {connections.length === 0
            ? 'Connections'
            : `${connections.length} ${connections.length === 1 ? 'connection' : 'connections'}`}
        </GroupLabel>
        {connections.length === 0 ? (
          <div className="rounded-[12px] border border-[var(--soromi-border)] px-[18px] py-6 text-[13px] text-[var(--soromi-text-muted)]">
            Not connected to any account yet.
          </div>
        ) : (
          <SettingsGroup>
            {connections.map((connection) => (
              <ConnectionRow
                key={`${connection.agent}/${connection.account}/${connection.item.id}`}
                connection={connection}
                named={connection.item.name !== preset?.id && connection.item.name !== name}
                sharedWith={lists[`${connection.agent}/${connection.account}`]?.sharedWith ?? []}
                signIn={integrations.signInOf(connection, connection.item.name)}
                onSignIn={() => integrations.signIn(connection, connection.item.name)}
                onRetry={() => integrations.refresh(connection)}
                onToggle={(on) => integrations.toggle(connection, connection.item.name, on)}
                onOpen={() => show(connection)}
              />
            ))}
          </SettingsGroup>
        )}
      </div>

      {connecting && (
        <ConnectIntegrationDialog
          entry={entry}
          preset={preset}
          needs={needs}
          uses={uses}
          machine={machine}
          onClose={() => setConnecting(false)}
          onConnect={(login, how) => {
            if (how.copy) integrations.copy(how.copy, login, how.copy.item)
            else integrations.add(login, how.name, how.spec, how.signIn)
            setConnecting(false)
          }}
        />
      )}
      {details && (
        <IntegrationDetails
          key={`${details.agent}/${details.account}/${details.item.id}`}
          item={details.item}
          login={details}
          saving={integrations.saving}
          saveError={integrations.saveError}
          onSave={(edit, revision) => integrations.save(details, details.item, edit, revision)}
          onSaveSeen={integrations.forgetSaved}
          onSignIn={() => {
            show(null)
            integrations.signIn(details, details.item.name)
          }}
          onRemove={() => {
            show(null)
            setRemoving(details)
          }}
          onClose={() => show(null)}
        />
      )}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={`Disconnect ${removing?.item.name ?? ''} from ${removing?.account ?? ''}?`}
        destructive
        confirmLabel="Disconnect"
        onConfirm={() => {
          if (removing) integrations.remove(removing, removing.item.name)
          setRemoving(null)
        }}
      >
        {removing && (
          <>
            It comes out of {agentLabel(removing.agent)}'s config for{' '}
            {joinNames([
              removing.account,
              ...(lists[`${removing.agent}/${removing.account}`]?.sharedWith ?? []),
            ])}
            .
            {removing.item.transport !== 'stdio' &&
              ` ${agentLabel(removing.agent)} is asked to clear the sign-in it saved for it, too.`}
          </>
        )}
      </ConfirmDialog>
    </div>
  )
}

function ConnectionRow({
  connection: { agent, account, item },
  named,
  sharedWith,
  signIn,
  onSignIn,
  onRetry,
  onToggle,
  onOpen,
}: {
  connection: IntegrationConnection
  /** It goes by a name of its own there. */
  named: boolean
  sharedWith: string[]
  signIn: IntegrationLoginState | undefined
  onSignIn: () => void
  onRetry: () => void
  onToggle: (on: boolean) => void
  onOpen: () => void
}) {
  const workspaces = useClientStore((s) => s.workspaces)
  const used = workspacesUsing(workspaces, account, agent)
  // A sign-in under way says so in place of the standing it is about to change.
  const going = signIn !== undefined && signIn.state !== 'failed'
  const badge = going ? null : integrationStatusLabel(item)
  const words = signIn?.state === 'failed' ? signIn.error : item.error
  return (
    <div className="flex items-center gap-3.5 px-[18px] py-4">
      <AccountTile name={account} />
      <div className="min-w-0 flex-1 leading-[1.4]">
        <div className="flex items-center gap-2">
          <span className="truncate text-[14px] text-[var(--soromi-text)]">{account}</span>
          {named && (
            <span className="truncate text-[12.5px] text-[var(--soromi-text-muted)]">
              as {item.name}
            </span>
          )}
          {badge && <Badge {...badge} />}
        </div>
        <div className="flex min-w-0 items-center gap-1.5 text-[13px] text-[var(--soromi-text-muted)]">
          <ProviderIcon provider={agent} size={13} />
          <span className="flex-none">{agentLabel(agent)}</span>
          <span className="truncate" title={used.join(', ') || undefined}>
            · {used.length > 0 ? `Used in ${joinNames(used)}` : 'No workspace uses this yet'}
            {sharedWith.length > 0 && ` · Same list as ${joinNames(sharedWith)}`}
          </span>
        </div>
        {words && <div className="text-[12.5px] text-[var(--soromi-danger)]">{words}</div>}
        {signIn?.state === 'done' && (
          <div className="flex items-center gap-1.5 text-[12.5px] text-[var(--soromi-accent)]">
            <CheckSvg width={12} height={12} className="flex-none" />
            Signed in
          </div>
        )}
        {(signIn?.state === 'waiting' || signIn?.state === 'browser') && (
          <div className="flex items-center gap-1.5 text-[12.5px] text-[var(--soromi-amber-text)]">
            <Spinner size={12} className="flex-none text-[var(--soromi-amber-text)]" />
            {signIn.state === 'waiting'
              ? 'Opening your browser to sign in…'
              : 'Finish signing in in your browser.'}
            {signIn.url && (
              <button
                type="button"
                className="cursor-pointer appearance-none border-none bg-transparent p-0 text-[12.5px] text-[var(--soromi-accent)] underline-offset-2 hover:underline"
                onClick={() => signIn.url && openExternal(signIn.url)}
              >
                Open the page
              </button>
            )}
          </div>
        )}
      </div>
      {!going && integrationCanLogin(item) && (
        <button type="button" className={SETTINGS_BUTTON} onClick={onSignIn}>
          Sign in
        </button>
      )}
      {!signIn && item.enabled && item.status === 'failed' && (
        <button type="button" className={SETTINGS_BUTTON} onClick={onRetry}>
          Retry
        </button>
      )}
      <Switch
        checked={item.enabled}
        onCheckedChange={onToggle}
        aria-label={`Use ${item.name} in ${account}`}
      />
      <button
        type="button"
        className={SETTINGS_ICON}
        onClick={onOpen}
        title="Settings"
        aria-label={`Settings for ${account}`}
      >
        <GearSvg width={15} height={15} />
      </button>
    </div>
  )
}
