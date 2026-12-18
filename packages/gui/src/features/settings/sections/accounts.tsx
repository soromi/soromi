import { useEffect, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'

//Packages
import {
  type AccountView,
  INTEGRATION_AGENTS,
  SETUP_AGENTS,
  accountIntegrationsLine,
  accountViews,
  agentLabel,
  isSigningIn,
  loginFolder,
  loginKey,
  useClientStore,
  useTransport,
  withLogin,
} from '@soromi/client'
import { ProviderIcon, cn } from '@soromi/ui'

//Icons
import PlusSvg from '@/assets/icons/plus.svg?react'

//Components
import { AccountDetails } from '../account-details'
import { AddLoginDialog, type AddLoginTo } from '../add-login-dialog'
import {
  AccountTile,
  Chevron,
  SETTINGS_PRIMARY,
  SettingsGroup,
  SettingsPage,
  WarnDot,
} from '../layout'
import { SignInDialog, type SignInTarget } from '../sign-in-dialog'
import { useIntegrationLists } from '../use-integrations'

//Types
import type { SettingsTarget } from '@/stores/app-store'

/**
 * Settings › Accounts: every account, with the agents it is signed in to and what of it wants the
 * person; opened, its logins and integrations. The default account, the computer user's own logins,
 * leads.
 */
export function AccountsSection({
  at,
  onGo,
}: {
  at: SettingsTarget
  onGo: (target: SettingsTarget) => void
}) {
  const transport = useTransport()
  const { profiles, lists } = useIntegrationLists()
  const { providerStatus, signIns } = useClientStore(
    useShallow((s) => ({ providerStatus: s.providerStatus, signIns: s.signIns })),
  )
  const [adding, setAdding] = useState<AddLoginTo | null>(
    at.addAccount ? { to: 'new', agent: at.addAccount } : null,
  )
  const [signingIn, setSigningIn] = useState<SignInTarget | null>(null)
  // A login just added: signed in to, unless its folder turns out to be already.
  const [added, setAdded] = useState<SignInTarget | null>(null)

  const accounts = accountViews(profiles, providerStatus)
  const opened = accounts.find((account) => account.name === at.account)

  // How each login stands, and the computer user's own.
  const checks = JSON.stringify([
    ...SETUP_AGENTS.map((agent) => [agent, '']),
    ...profiles.flatMap((profile) =>
      Object.entries(profile.providers).map(([agent, config]) => [agent, config?.configDir ?? '']),
    ),
  ])
  useEffect(() => {
    for (const [provider, configDir] of JSON.parse(checks) as [string, string][]) {
      transport.send({ type: 'check-provider', provider, configDir })
    }
  }, [transport, checks])

  // One signed in to is asked after again, so what shows is what it says itself.
  const done = JSON.stringify(
    Object.entries(signIns)
      .filter(([, step]) => step?.state === 'done')
      .map(([key]) => key.split('::')),
  )
  useEffect(() => {
    for (const [provider = '', configDir = ''] of JSON.parse(done) as string[][]) {
      transport.send({ type: 'check-provider', provider, configDir })
    }
  }, [transport, done])

  // One already going (started from a phone, say) is picked up where it is, not started over.
  const signIn = (target: SignInTarget) => {
    const { provider, configDir } = target
    if (!isSigningIn(signIns[loginKey(provider, configDir)])) {
      transport.send({ type: 'start-sign-in', provider, configDir })
    }
    setSigningIn(target)
  }

  const addLogin = (account: string, provider: string, configDir: string) => {
    const own = adding?.to === 'own'
    setAdding(null)
    if (!own) {
      transport.send({
        type: 'save-account',
        profile: withLogin(profiles, account, provider, configDir),
      })
      transport.send({ type: 'check-provider', provider, configDir })
    }
    setAdded({ account, provider, configDir })
    onGo({ section: 'accounts', account })
  }
  const addedStatus = added && providerStatus[loginKey(added.provider, added.configDir)]
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when it is known how it stands.
  useEffect(() => {
    if (!added || addedStatus === undefined) return
    setAdded(null)
    if (!addedStatus) signIn(added)
  }, [added, addedStatus])

  return (
    <>
      {opened ? (
        <AccountDetails
          key={opened.name}
          account={opened}
          onBack={() => onGo({ section: 'accounts' })}
          onGo={onGo}
          onAddLogin={() =>
            setAdding({
              to: opened.own ? 'own' : 'account',
              name: opened.name,
              has: opened.logins.map((login) => login.agent),
            })
          }
          onSignIn={(login) =>
            signIn({ account: opened.name, provider: login.agent, configDir: login.configDir })
          }
        />
      ) : (
        <SettingsPage
          title="Accounts"
          description="Each account is a set of logins, one per agent, kept in a folder of its own. A workspace runs its agents under one of them."
          action={
            <button
              type="button"
              className={SETTINGS_PRIMARY}
              onClick={() => setAdding({ to: 'new' })}
            >
              <PlusSvg width={13} height={13} />
              Add account
            </button>
          }
        >
          <SettingsGroup
            label={`${accounts.length} ${accounts.length === 1 ? 'account' : 'accounts'}`}
            hint="Point an agent at a folder you already use (~/.claude), or a new one: then sign in to it from here."
          >
            {accounts.map((account) => (
              <AccountRow
                key={account.name}
                account={account}
                summary={summaryOf(account, lists)}
                onOpen={() => onGo({ section: 'accounts', account: account.name })}
              />
            ))}
          </SettingsGroup>
        </SettingsPage>
      )}

      <AddLoginDialog
        adding={adding}
        profiles={profiles}
        onClose={() => setAdding(null)}
        onAdd={addLogin}
      />
      <SignInDialog target={signingIn} onClose={() => setSigningIn(null)} />
    </>
  )
}

/** What an account comes to: the logins that are out, or else its integrations. */
function summaryOf(
  account: AccountView,
  lists: ReturnType<typeof useIntegrationLists>['lists'],
): { text: string; warn: boolean } | undefined {
  const out = account.logins.filter((login) => login.signedIn === false).length
  if (out > 0) {
    return { text: out === 1 ? 'Not signed in' : `${out} logins not signed in`, warn: true }
  }
  const agents = INTEGRATION_AGENTS.filter(
    (agent) => account.own || account.logins.some((login) => login.agent === agent),
  )
  return accountIntegrationsLine(account.name, agents, lists)
}

function AccountRow({
  account,
  summary,
  onOpen,
}: {
  account: AccountView
  summary: { text: string; warn: boolean } | undefined
  onOpen: () => void
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full cursor-pointer appearance-none items-center gap-4 border-none bg-transparent px-5 py-4 text-left transition-colors hover:bg-[var(--soromi-bg-hover)]"
    >
      <AccountTile name={account.name} size={38} />
      <span className="flex min-w-0 flex-1 flex-col gap-2">
        <span className="truncate text-[15px] text-[var(--soromi-text)]">{account.name}</span>
        {account.logins.length === 0 ? (
          <span className="text-[12.5px] text-[var(--soromi-text-muted)]">No logins</span>
        ) : (
          <span className="flex gap-1.5">
            {account.logins.map((login) => (
              <span
                key={login.agent}
                title={`${agentLabel(login.agent)} · ${loginFolder(login)}${
                  login.signedIn === false ? ' · Not signed in' : ''
                }`}
                className="relative flex h-[28px] w-[28px] items-center justify-center rounded-[8px] bg-[var(--soromi-bg-hover)] text-[var(--soromi-text)]"
              >
                <ProviderIcon provider={login.agent} size={15} />
                {login.signedIn === false && (
                  <span className="-top-0.5 -right-0.5 absolute flex">
                    <WarnDot />
                  </span>
                )}
              </span>
            ))}
          </span>
        )}
      </span>
      {summary && (
        <span
          className={cn(
            'flex items-center gap-2 text-[13px]',
            summary.warn ? 'text-[var(--soromi-amber-text)]' : 'text-[var(--soromi-text-muted)]',
          )}
        >
          {summary.warn && <WarnDot />}
          {summary.text}
        </span>
      )}
      <Chevron className="text-[var(--soromi-text-faint)]" />
    </button>
  )
}
