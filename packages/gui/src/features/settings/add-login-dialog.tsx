import { useEffect, useState } from 'react'

//Packages
import { accountNameProblem, accountNameTaken, agentLabel } from '@soromi/client'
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

//Constants
import { isDesktop } from '@/config'
import { PROVIDERS } from '@/config/providers'

//Utils
import { pickFolder } from '@/lib/host'

//Components
import { DIALOG_FIELD, DIALOG_LABEL, SETTINGS_BUTTON, SETTINGS_PRIMARY } from './layout'

//Types
import type { AccountProfile } from '@soromi/protocol'

/** What a login is added to: a new account, one there is, or the computer user's own. */
export type AddLoginTo =
  | { to: 'new'; agent?: string }
  | { to: 'account'; name: string; has: string[] }
  | { to: 'own'; name: string; has: string[] }

/**
 * Adds a login: which agent's, and the folder it is kept in (one there already keeps its login, a
 * new one is signed in to), under a new account's name when it is for one. The computer user's own
 * are kept where each agent keeps them, so there is only the agent to pick.
 */
export function AddLoginDialog({
  adding,
  profiles,
  onClose,
  onAdd,
}: {
  adding: AddLoginTo | null
  profiles: AccountProfile[]
  onClose: () => void
  onAdd: (account: string, agent: string, configDir: string) => void
}) {
  const [name, setName] = useState('')
  const [agent, setAgent] = useState<string | null>(null)
  const [dir, setDir] = useState<string | null>(null)
  useEffect(() => {
    if (adding) {
      setName('')
      setAgent(adding.to === 'new' ? (adding.agent ?? null) : null)
      setDir(null)
    }
  }, [adding])
  if (!adding) return null

  const isNew = adding.to === 'new'
  const has = isNew ? [] : adding.has
  const chosen = agent ?? PROVIDERS.find(({ value }) => !has.includes(value))?.value ?? 'claude'
  const account = isNew ? name.trim() : adding.name
  const folder = dir ?? `~/.${chosen}${account ? `-${account}` : ''}`
  const sharedWith = profiles.find(
    (profile) => profile.name !== account && profile.providers[chosen]?.configDir === folder.trim(),
  )
  const nameProblem =
    isNew && account
      ? (accountNameProblem(account) ??
        (accountNameTaken(account, profiles) ? 'There is an account called that.' : null))
      : null
  const ready = account !== '' && !nameProblem && folder.trim() !== ''

  const submit = () => {
    if (!ready) return
    onAdd(account, chosen, adding.to === 'own' ? '' : folder.trim())
  }
  const choose = async () => {
    const picked = await pickFolder('Pick the config directory')
    if (picked) setDir(picked)
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        hideClose
        aria-describedby={undefined}
        className="flex w-[442px] max-w-[94vw] flex-col gap-0 overflow-hidden rounded-[16px] p-0"
      >
        <form
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          <div className="flex flex-col gap-4 px-5 pt-5 pb-5">
            <DialogTitle className="font-semibold text-[16px] text-[var(--soromi-text)]">
              {isNew ? 'Add account' : `Add a login to ${adding.name}`}
            </DialogTitle>
            {isNew && (
              <div>
                <label htmlFor="ld-name" className={DIALOG_LABEL}>
                  Name
                </label>
                <input
                  id="ld-name"
                  className={DIALOG_FIELD}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="e.g. work"
                  spellCheck={false}
                />
                {nameProblem && (
                  <p className="m-0 mt-1.5 text-[12px] text-[var(--soromi-danger)]">
                    {nameProblem}
                  </p>
                )}
              </div>
            )}
            <div>
              <span className={DIALOG_LABEL}>Provider</span>
              <Select
                value={chosen}
                onValueChange={(value) => {
                  if (!value) return
                  setAgent(value)
                  setDir(null)
                }}
              >
                <SelectTrigger className="h-9 rounded-[9px] bg-transparent" aria-label="Provider">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PROVIDERS.map(({ value }) => (
                    <SelectItem key={value} value={value} disabled={has.includes(value)}>
                      <span className="flex items-center gap-2.5">
                        <ProviderIcon provider={value} size={14} />
                        {agentLabel(value)}
                        {has.includes(value) && (
                          <span className="text-[var(--soromi-text-faint)]">Added</span>
                        )}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {adding.to === 'own' ? (
              <p className="m-0 text-[12.5px] text-[var(--soromi-text-muted)] leading-[1.5]">
                Signs {agentLabel(chosen)} in for this computer’s user, outside Soromi too.
              </p>
            ) : (
              <div>
                <label htmlFor="ld-dir" className={DIALOG_LABEL}>
                  Config directory
                </label>
                <div className="flex gap-2">
                  <input
                    id="ld-dir"
                    className={cn(DIALOG_FIELD, '[font-family:var(--soromi-font-mono)]')}
                    value={folder}
                    onChange={(event) => setDir(event.target.value)}
                    spellCheck={false}
                  />
                  {isDesktop && (
                    <button type="button" className={cn(SETTINGS_BUTTON, 'h-9')} onClick={choose}>
                      Choose…
                    </button>
                  )}
                </div>
                <p className="m-0 mt-1.5 text-[12px] text-[var(--soromi-text-muted)] leading-[1.5]">
                  {sharedWith
                    ? `${sharedWith.name} uses this folder too, so they share the login and its integrations.`
                    : 'Use a folder you already have to keep its login, or a new one to sign in fresh.'}
                </p>
              </div>
            )}
          </div>
          <div className="flex justify-end gap-2 border-[var(--soromi-border)] border-t px-5 py-3.5">
            <button type="button" className={SETTINGS_BUTTON} onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className={SETTINGS_PRIMARY} disabled={!ready}>
              Add and sign in
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
