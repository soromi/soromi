//Packages
import {
  type AccountView,
  agentLabel,
  modelName,
  modelsFor,
  savedModelOf,
  useClientStore,
  useSavedModels,
} from '@soromi/client'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  ProviderIcon,
  cn,
} from '@soromi/ui'

//Components
import { Chevron, GroupLabel, SETTINGS_BUTTON, SettingsGroup } from './layout'

//Types
import type { ProviderModels } from '@soromi/client'
import type { SavedModel } from '@soromi/protocol'

/**
 * The model each of an account's agents starts new sessions with when none is picked, as the
 * agent keeps it itself, so a terminal session gets it too. Choosing "Default" in a chat runs it;
 * picking a model in a chat changes that chat alone.
 */
export function DefaultModels({ account }: { account: AccountView }) {
  const catalogs = useClientStore((s) => s.models)
  const logins = account.logins
    .filter((login) => modelsFor(catalogs, login.agent))
    .map((login) => ({ agent: login.agent, account: account.name }))
  const { saved, set } = useSavedModels(logins)
  const told = saved.filter((one) => one.account === account.name)
  if (logins.length === 0) return null

  return (
    <div className="flex flex-col gap-2.5">
      <GroupLabel>Default models</GroupLabel>
      <SettingsGroup>
        {logins.map((login) => {
          const models = modelsFor(catalogs, login.agent)
          if (!models) return null
          return (
            <DefaultModelRow
              key={login.agent}
              agent={login.agent}
              models={models}
              told={told.find((one) => one.agent === login.agent)}
              current={savedModelOf(told, login)}
              onPick={(model) => set(login, model)}
            />
          )
        })}
      </SettingsGroup>
    </div>
  )
}

function DefaultModelRow({
  agent,
  models,
  told,
  current,
  onPick,
}: {
  agent: string
  models: ProviderModels
  told: SavedModel | undefined
  /** `null`: the agent's built-in default; `undefined`: not known yet, or unreadable. */
  current: string | null | undefined
  onPick: (model: string | null) => void
}) {
  const own = models.models.find((option) => option.value === null)
  const picks = models.models.filter((option) => option.value !== null)
  const name = agentLabel(agent)
  // A model the account names that the list doesn't have stays choosable as it is.
  const unlisted = current && !picks.some((option) => option.value === current) ? current : null
  const shown =
    current === undefined
      ? 'Checking…'
      : current === null
        ? `${name}’s default`
        : modelName(models, current)

  return (
    <div className="flex min-h-[64px] items-center gap-3.5 px-[18px] py-3">
      <span className="flex w-5 flex-none justify-center text-[var(--soromi-text)]">
        <ProviderIcon provider={agent} size={16} />
      </span>
      <div className="min-w-0 flex-1 leading-[1.4]">
        <div className="text-[14px] text-[var(--soromi-text)]">{name}</div>
        <div className="text-[12px] text-[var(--soromi-text-muted)]">
          {told?.error ??
            (told?.file
              ? `New sessions start with it. Kept in ${told.file}`
              : 'New sessions start with it.')}
        </div>
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className={cn(SETTINGS_BUTTON, 'max-w-[220px]')}
            disabled={current === undefined}
            aria-label={`Default model for ${name}`}
          >
            <span className="truncate">{shown}</span>
            <Chevron className="flex-none rotate-90" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-[320px]">
          <Pick
            label={`${name}’s default`}
            hint={own?.description ?? `Whatever ${name} picks`}
            on={current === null}
            onSelect={() => onPick(null)}
          />
          {picks.map((option) => (
            <Pick
              key={option.value}
              label={option.label}
              hint={option.description}
              on={current === option.value}
              onSelect={() => onPick(option.value)}
            />
          ))}
          {unlisted && (
            <Pick label={unlisted} hint="Set outside Soromi" on onSelect={() => onPick(unlisted)} />
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

function Pick({
  label,
  hint,
  on,
  onSelect,
}: {
  label: string
  hint: string
  on: boolean
  onSelect: () => void
}) {
  return (
    <DropdownMenuItem onSelect={onSelect} className="flex flex-col items-start gap-0.5">
      <span className={cn('text-[13px]', on && 'text-[var(--soromi-accent)]')}>{label}</span>
      <span className="text-[11.5px] text-[var(--soromi-text-faint)] leading-[1.4]">{hint}</span>
    </DropdownMenuItem>
  )
}
