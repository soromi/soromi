import { useState } from 'react'

//Packages
import {
  type DirectoryEntry,
  EMPTY_INTEGRATION_FORM,
  INTEGRATION_AGENTS,
  type IntegrationConnection,
  type IntegrationPreset,
  agentLabel,
  agentTakesPreset,
  agentTakesTransport,
  formFromPreset,
  formProblem,
  freeName,
  integrationAccounts,
  integrationsKey,
  isRequirementBusy,
  missingRequirements,
  specFromForm,
  specOnMachine,
  useClientStore,
} from '@soromi/client'
import {
  Dialog,
  DialogContent,
  DialogTitle,
  ProviderIcon,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  cn,
} from '@soromi/ui'

//Store
import { useAppStore } from '@/stores/app-store'

//Components
import { DIALOG_FIELD, DIALOG_LABEL, SETTINGS_BUTTON, SETTINGS_PRIMARY } from './layout'

import { RequirementList } from './requirement-list'

//Types
import type { IntegrationSpec } from '@soromi/protocol'
import type { IntegrationLogin } from './use-integrations'
import type { useRequirements } from './use-requirements'

/** How it is connected: as the catalog has it, or brought over from another account. */
export type ConnectHow =
  | { copy?: undefined; name: string; spec: IntegrationSpec; signIn: boolean }
  | { copy: IntegrationConnection }

/**
 * Connects an integration to one more account: which agent, and which of its accounts does not have
 * it yet. One of the catalog is set up anew, with what it needs of the person; one of their own is
 * brought over from an account that has it.
 */
export function ConnectIntegrationDialog({
  entry,
  preset,
  needs,
  uses,
  machine,
  onClose,
  onConnect,
}: {
  entry: DirectoryEntry | undefined
  preset: IntegrationPreset | undefined
  /** What it needs on this computer, and how that stands. */
  needs: string[]
  /** What it can do more with, which does not hold it back. */
  uses: string[]
  machine: ReturnType<typeof useRequirements>
  onClose: () => void
  onConnect: (login: IntegrationLogin, how: ConnectHow) => void
}) {
  const profiles = useClientStore((s) => s.accounts)
  const lists = useAppStore((s) => s.integrations)
  const connections = entry?.connections ?? []
  const name = entry?.name ?? preset?.name ?? ''

  const takes = (agent: string) =>
    preset
      ? agentTakesPreset(agent, preset)
      : connections.some(({ item }) => agentTakesTransport(agent, item.transport))
  const has = (agent: string, account: string) =>
    connections.some((one) => one.agent === agent && one.account === account)
  const free = (agent: string) =>
    integrationAccounts(profiles, agent).filter((account) => !has(agent, account))
  const agents = INTEGRATION_AGENTS.filter(takes)

  const [pickedAgent, setAgent] = useState<string | null>(null)
  const [pickedAccount, setAccount] = useState<string | null>(null)
  const [param, setParam] = useState('')
  const agent = pickedAgent ?? agents.find((one) => free(one).length > 0) ?? agents[0] ?? 'claude'
  const account =
    pickedAccount && free(agent).includes(pickedAccount) ? pickedAccount : free(agent)[0]
  const list = account ? lists[integrationsKey(agent, account)] : undefined

  const form = preset ? { ...formFromPreset(preset), param } : EMPTY_INTEGRATION_FORM
  // From the same agent when one has it: that one is brought over whole.
  const source =
    connections.find((one) => one.agent === agent) ??
    connections.find(({ item }) => agentTakesTransport(agent, item.transport))
  const problem = preset ? formProblem(agent, form) : source ? null : 'There is none to copy.'
  // Shown here until it is there and through its sign-in, so none of it has to be found first.
  const all = [...needs, ...uses]
  const missing = missingRequirements(needs, machine.requirements)
  const [lacked, setLacked] = useState(false)
  if (missingRequirements(all, machine.requirements).length > 0 && !lacked) setLacked(true)
  const lacking = lacked || all.some((id) => isRequirementBusy(machine.steps[id]))
  const ready = account !== undefined && problem === null && missing.length === 0

  const submit = () => {
    if (!ready || account === undefined) return
    const login = { agent, account }
    if (preset) {
      const taken = (list?.items ?? [])
        .filter((item) => item.scope === 'account')
        .map((item) => item.name)
      const signIn = preset.transport !== 'stdio' && preset.auth === 'oauth'
      const spec = specOnMachine(
        specFromForm(form),
        needs.flatMap((id) => machine.requirements[id] ?? []),
      )
      onConnect(login, { name: freeName(preset.id, taken), spec, signIn })
    } else if (source) onConnect(login, { copy: source })
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        hideClose
        aria-describedby={undefined}
        className="flex max-h-[88vh] w-[422px] max-w-[94vw] flex-col gap-0 overflow-y-auto rounded-[16px] p-0"
      >
        <form
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          <div className="flex flex-col gap-4 px-5 pt-5 pb-5">
            <DialogTitle className="font-semibold text-[16px] text-[var(--soromi-text)]">
              Connect {name}
            </DialogTitle>
            {lacking && (
              <div>
                <span className={DIALOG_LABEL}>On this computer</span>
                <RequirementList ids={all} uses={uses} machine={machine} />
              </div>
            )}
            <div>
              <span className={DIALOG_LABEL}>Provider</span>
              <Select
                value={agent}
                onValueChange={(value) => {
                  if (!value) return
                  setAgent(value)
                  setAccount(null)
                }}
              >
                <SelectTrigger className="h-9 rounded-[9px] bg-transparent" aria-label="Provider">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {INTEGRATION_AGENTS.map((one) => (
                    <SelectItem key={one} value={one} disabled={!takes(one)}>
                      <span className="flex items-center gap-2.5">
                        <ProviderIcon provider={one} size={14} />
                        {agentLabel(one)}
                        <span className="text-[var(--soromi-text-faint)]">
                          {!takes(one)
                            ? 'Not supported yet'
                            : free(one).length === 0
                              ? 'All connected'
                              : ''}
                        </span>
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <span className={DIALOG_LABEL}>Account</span>
              {account === undefined ? (
                <p className="m-0 text-[13px] text-[var(--soromi-text-muted)]">
                  Every {agentLabel(agent)} account already has it.
                </p>
              ) : (
                <Select value={account} onValueChange={(value) => value && setAccount(value)}>
                  <SelectTrigger className="h-9 rounded-[9px] bg-transparent" aria-label="Account">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {integrationAccounts(profiles, agent).map((one) => (
                      <SelectItem key={one} value={one} disabled={has(agent, one)}>
                        <span className="flex items-center gap-2.5">
                          {one}
                          {has(agent, one) && (
                            <span className="text-[var(--soromi-text-faint)]">Connected</span>
                          )}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              {list?.path && (
                <p className="m-0 mt-2 truncate text-[12px] text-[var(--soromi-text-muted)] [font-family:var(--soromi-font-mono)]">
                  {list.path}
                </p>
              )}
            </div>
            {preset?.param && (
              <div>
                <label htmlFor="ic-param" className={DIALOG_LABEL}>
                  {preset.param.label}
                  {preset.param.optional && ' (optional)'}
                </label>
                <input
                  id="ic-param"
                  type={preset.param.into === 'url' ? 'text' : 'password'}
                  className={cn(DIALOG_FIELD, '[font-family:var(--soromi-font-mono)]')}
                  value={param}
                  onChange={(event) => setParam(event.target.value)}
                  placeholder={preset.param.placeholder}
                  spellCheck={false}
                />
                {preset.param.hint && (
                  <p className="m-0 mt-1.5 text-[12px] text-[var(--soromi-text-muted)] leading-[1.5]">
                    {preset.param.hint}
                  </p>
                )}
              </div>
            )}
            {!preset && source && account !== undefined && (
              <p className="m-0 text-[12px] text-[var(--soromi-text-muted)] leading-[1.5]">
                Copied from {source.account}
                {source.agent === agent ? '' : ` (${agentLabel(source.agent)})`}, with its keys and
                variables.
              </p>
            )}
          </div>
          <div className="flex justify-end gap-2 border-[var(--soromi-border)] border-t px-5 py-3.5">
            <button type="button" className={SETTINGS_BUTTON} onClick={onClose}>
              Cancel
            </button>
            <button
              type="submit"
              className={SETTINGS_PRIMARY}
              disabled={!ready}
              title={
                problem ?? (missing.length > 0 ? `Install ${missing[0]?.name} first.` : undefined)
              }
            >
              Connect
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
