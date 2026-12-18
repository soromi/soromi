import { useState } from 'react'

//Packages
import {
  type AccountLogin,
  type AccountView,
  INTEGRATION_AGENTS,
  type IntegrationConnection,
  agentLabel,
  integrationKey,
  integrationStatusLabel,
  integrationsKey,
  isSigningIn,
  joinNames,
  loginFolder,
  loginKey,
  tint,
  useClientStore,
  useTransport,
  withoutLogin,
  workspaceColor,
  workspaceInitials,
  workspacesUsing,
} from '@soromi/client'
import { ConfirmDialog, ProviderIcon } from '@soromi/ui'

//Constants
import { PROVIDERS } from '@/config/providers'

//Store
import { useAppStore } from '@/stores/app-store'

//Icons
import TrashSvg from '@/assets/icons/trash.svg?react'

//Components
import { DefaultModels } from './default-models'
import { IntegrationTile } from './integration-tile'
import {
  AccountTile,
  BackLink,
  Badge,
  Chevron,
  GroupLabel,
  SETTINGS_BUTTON,
  SETTINGS_ICON,
  SettingsGroup,
  TEXT_ACTION,
  WarnDot,
} from './layout'
import { OtherIntegrations } from './other-integrations'

//Types
import type { SettingsTarget } from '@/stores/app-store'

/** How many of the workspaces using an account get a tile of their own. */
const TILES = 5

/**
 * One account: the workspaces that use it, its logins, and the integrations its agents have. The
 * default account is the computer user's own logins: there is nothing of it to remove.
 */
export function AccountDetails({
  account,
  onBack,
  onGo,
  onAddLogin,
  onSignIn,
}: {
  account: AccountView
  onBack: () => void
  onGo: (target: SettingsTarget) => void
  onAddLogin: () => void
  onSignIn: (login: AccountLogin) => void
}) {
  const transport = useTransport()
  const profile = useClientStore((s) => s.accounts.find((one) => one.name === account.name))
  const workspaces = useClientStore((s) => s.workspaces)
  const signIns = useClientStore((s) => s.signIns)
  const lists = useAppStore((s) => s.integrations)
  const [removing, setRemoving] = useState<AccountLogin | null>(null)
  const [deleting, setDeleting] = useState(false)

  const used = workspacesUsing(workspaces, account.name)
  const names = workspaces.map((workspace) => workspace.name)
  const agents = INTEGRATION_AGENTS.filter(
    (agent) => account.own || account.logins.some((login) => login.agent === agent),
  )
  const listed = agents.map((agent) => ({ agent, ...lists[integrationsKey(agent, account.name)] }))
  const own: IntegrationConnection[] = listed.flatMap(({ agent, items }) =>
    (items ?? [])
      .filter((item) => item.scope === 'account')
      .map((item) => ({ agent, account: account.name, item })),
  )
  const others = listed.flatMap(({ items }) =>
    (items ?? []).filter((item) => item.scope !== 'account'),
  )
  const canAdd = account.logins.length < PROVIDERS.length

  return (
    <div className="flex flex-col gap-8">
      <BackLink label="Accounts" onClick={onBack} />
      <header className="-mt-2 flex items-center gap-4">
        <AccountTile name={account.name} size={46} />
        <div className="min-w-0 flex-1">
          <h2 className="m-0 truncate font-medium text-[22px] text-[var(--soromi-text)] tracking-[-0.01em]">
            {account.name}
          </h2>
          <div className="mt-1.5 flex items-center gap-2.5 text-[13.5px] text-[var(--soromi-text-muted)]">
            {used.length > 0 && (
              <span className="flex gap-1">
                {used.slice(0, TILES).map((name) => {
                  const color = workspaceColor(
                    name,
                    workspaces.find((workspace) => workspace.name === name)?.color,
                  )
                  return (
                    <span
                      key={name}
                      title={name}
                      className="flex h-[22px] w-[22px] items-center justify-center rounded-[6px] font-semibold text-[9.5px]"
                      style={{ background: tint(color, 22), color }}
                    >
                      {workspaceInitials(name, names)}
                    </span>
                  )
                })}
                {used.length > TILES && (
                  <span className="flex h-[22px] items-center rounded-[6px] bg-[var(--soromi-bg-hover)] px-1.5 text-[10.5px]">
                    +{used.length - TILES}
                  </span>
                )}
              </span>
            )}
            <span title={used.join(', ') || undefined}>
              {account.own && 'The logins of this computer’s user. '}
              {used.length === 0
                ? 'Not used by any workspace yet'
                : used.length === names.length && used.length > 1
                  ? 'Used by every workspace'
                  : `Used by ${joinNames(used)}`}
            </span>
          </div>
        </div>
      </header>

      <div className="flex flex-col gap-2.5">
        <GroupLabel
          action={
            canAdd && (
              <button type="button" className={TEXT_ACTION} onClick={onAddLogin}>
                + Add login
              </button>
            )
          }
        >
          Logins
        </GroupLabel>
        {account.logins.length === 0 ? (
          <Empty>No logins yet. Add one to use this account.</Empty>
        ) : (
          <SettingsGroup>
            {account.logins.map((login) => (
              <LoginRow
                key={login.agent}
                login={login}
                signingIn={isSigningIn(signIns[loginKey(login.agent, login.configDir)])}
                onSignIn={() => onSignIn(login)}
                onRemove={account.own ? undefined : () => setRemoving(login)}
              />
            ))}
          </SettingsGroup>
        )}
      </div>

      <DefaultModels account={account} />

      <div className="flex flex-col gap-2.5">
        <GroupLabel
          action={
            <button
              type="button"
              className={TEXT_ACTION}
              onClick={() => onGo({ section: 'integrations' })}
            >
              Browse all
            </button>
          }
        >
          Integrations
        </GroupLabel>
        {own.length === 0 ? (
          <Empty>No integrations yet.</Empty>
        ) : (
          <SettingsGroup>
            {own.map((connection) => (
              <IntegrationLine
                key={`${connection.agent}/${connection.item.id}`}
                connection={connection}
                showAgent={agents.length > 1}
                onOpen={() =>
                  onGo({ section: 'integrations', integration: integrationKey(connection.item) })
                }
              />
            ))}
          </SettingsGroup>
        )}
        <OtherIntegrations items={others} />
      </div>

      {!account.own && (
        <button
          type="button"
          onClick={() => setDeleting(true)}
          className="w-fit cursor-pointer appearance-none border-none bg-transparent p-0 text-[13px] text-[var(--soromi-danger)] hover:underline hover:underline-offset-2"
        >
          Delete account…
        </button>
      )}

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={`Remove ${agentLabel(removing?.agent ?? '')} from ${account.name}?`}
        destructive
        confirmLabel="Remove"
        onConfirm={() => {
          if (removing && profile) {
            transport.send({ type: 'save-account', profile: withoutLogin(profile, removing.agent) })
          }
          setRemoving(null)
        }}
      >
        Workspaces using {account.name} stop running {agentLabel(removing?.agent ?? '')} with it.
        The folder {removing && loginFolder(removing)} stays on your computer.
      </ConfirmDialog>
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={`Delete ${account.name}?`}
        destructive
        confirmLabel="Delete"
        onConfirm={() => {
          transport.send({ type: 'delete-account', name: account.name })
          setDeleting(false)
          onBack()
        }}
      >
        This deletes ~/.soromi/accounts/{account.name}, with any login kept in it. Logins kept in
        other folders stay where they are.
        {used.length > 0 && ` ${joinNames(used)} ${used.length === 1 ? 'uses' : 'use'} it now.`}
      </ConfirmDialog>
    </div>
  )
}

function LoginRow({
  login,
  signingIn,
  onSignIn,
  onRemove,
}: {
  login: AccountLogin
  signingIn: boolean
  onSignIn: () => void
  onRemove?: () => void
}) {
  return (
    <div className="flex min-h-[64px] items-center gap-3.5 px-[18px] py-3">
      <span className="flex w-5 flex-none justify-center text-[var(--soromi-text)]">
        <ProviderIcon provider={login.agent} size={16} />
      </span>
      <div className="min-w-0 flex-1 leading-[1.4]">
        <div className="text-[14px] text-[var(--soromi-text)]">{agentLabel(login.agent)}</div>
        <div
          title="Config directory"
          className="truncate text-[12px] text-[var(--soromi-text-muted)] [font-family:var(--soromi-font-mono)]"
        >
          {loginFolder(login)}
        </div>
      </div>
      {login.signedIn === true && (
        <span className="flex items-center gap-1.5 text-[13px] text-[var(--soromi-accent)]">
          <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />
          Signed in
        </span>
      )}
      {login.signedIn === undefined && (
        <span className="text-[13px] text-[var(--soromi-text-faint)]">Checking…</span>
      )}
      {login.signedIn === false && (
        <>
          <span className="flex items-center gap-1.5 text-[13px] text-[var(--soromi-amber-text)]">
            <WarnDot />
            {signingIn ? 'Signing in…' : 'Not signed in'}
          </span>
          <button type="button" className={SETTINGS_BUTTON} onClick={onSignIn}>
            {signingIn ? 'Show' : 'Sign in'}
          </button>
        </>
      )}
      {onRemove && (
        <button
          type="button"
          className={SETTINGS_ICON}
          onClick={onRemove}
          title="Remove"
          aria-label={`Remove ${agentLabel(login.agent)} login`}
        >
          <TrashSvg width={14} height={14} />
        </button>
      )}
    </div>
  )
}

/** An account's integration, on the way to its own page. */
function IntegrationLine({
  connection: { agent, item },
  showAgent,
  onOpen,
}: {
  connection: IntegrationConnection
  showAgent: boolean
  onOpen: () => void
}) {
  const badge = integrationStatusLabel(item)
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full cursor-pointer appearance-none items-center gap-3 border-none bg-transparent px-[18px] py-[11px] text-left hover:bg-[var(--soromi-bg-hover)]"
    >
      <IntegrationTile item={item} size={28} />
      <span className="truncate text-[14px] text-[var(--soromi-text)]">{item.name}</span>
      {showAgent && (
        <span className="text-[13px] text-[var(--soromi-text-muted)]">{agentLabel(agent)}</span>
      )}
      <span className="flex-1" />
      {badge && <Badge {...badge} />}
      <Chevron className="text-[var(--soromi-text-faint)]" />
    </button>
  )
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-[12px] border border-[var(--soromi-border)] px-[18px] py-5 text-[13px] text-[var(--soromi-text-muted)]">
      {children}
    </div>
  )
}
