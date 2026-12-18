import {
  agentLabel,
  agentOptionKey,
  defaultModelLine,
  effortLabel as labelFor,
  isCurrentAgent,
  selectedEffort,
  selectedModel,
} from '@soromi/core'
import { Check, ChevronDown } from 'lucide-react'
import { useState } from 'react'

//Components
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../components/ui/dropdown-menu'
import { ProviderIcon } from '../icons/provider-icon'
import { HandOverDialog } from './handover-dialog'
import { modelCatalog } from './model-catalog'

//Utils
import { cn } from '../lib/utils'

//Types
import type { AgentOption } from '@soromi/core'
import type { ReactNode } from 'react'

/** How many models show before the rest fold under "Older models". */
const FEATURED = 5

const BADGE =
  'ml-auto flex items-center gap-1.5 rounded-md bg-[var(--soromi-bg-hover)] px-2 py-1 font-medium text-[12px] text-[var(--soromi-text-dim)]'
const ROW =
  'flex w-full cursor-pointer items-center gap-2.5 rounded-[8px] px-2.5 py-2 text-left text-[13px] data-[highlighted]:bg-[var(--soromi-bg-hover)]'
const SECTION_LABEL = 'text-[12.5px] text-[var(--soromi-text-faint)]'

/**
 * The composer's one chip for what the chat runs as: its model, its reasoning effort and its
 * account, in that order. The menu behind it has the account at the top (unfolding the workspace's
 * other accounts for the agent, and its other agents), then the models (the first few, the rest
 * under "Older models"), then an effort slider for models that take one. Model and effort apply
 * live without closing it; an account switch closes it, since the session restarts.
 */
export function ModelAccountMenu({
  agent,
  account,
  accountIcon,
  model,
  effort,
  onModel,
  agentOptions = [],
  onAgent,
  onHandOver,
  savedModel,
}: {
  agent?: string
  account?: string
  /** Stands in for the agent's own icon when the agent is not known here. */
  accountIcon?: ReactNode
  model: string | null
  effort: string | null
  /** Absent: the model can't be changed (no picker shown). */
  onModel?: (model: string | null, effort: string | null) => void
  agentOptions?: AgentOption[]
  /** Absent: the account is shown, not changed. */
  onAgent?: (agent: string, account?: string) => void
  /** Hands the conversation over to another of the workspace's accounts for the same agent (see
   * `HandOverDialog`). Absent: no handing over from here. */
  onHandOver?: (account: string, keep: boolean) => void
  /** The model the account starts sessions with: `null` for the agent's built-in one, absent
   * while unknown. "Default" runs it, so its row says which it is. */
  savedModel?: string | null
}) {
  const catalog = onModel ? modelCatalog(agent) : null
  // Another agent is a switch (a fresh conversation there); another account of the same agent
  // is a hand-over, with the conversation copied along.
  const otherAgents = agentOptions.filter((option) => option.agent !== agent)
  const otherAccounts = agentOptions.filter(
    (option) => option.agent === agent && !isCurrentAgent(option, agent ?? '', account),
  )
  const switchable = Boolean(onAgent && agent && otherAgents.length > 0)
  const handable = Boolean(onHandOver && agent && otherAccounts.length > 0)
  const [accountsOpen, setAccountsOpen] = useState(false)
  const [olderOpen, setOlderOpen] = useState(false)
  const [handingOver, setHandingOver] = useState(false)

  const icon = agent ? <ProviderIcon provider={agent} size={14} /> : accountIcon

  // Nothing to choose: the account as a passive badge, as it has always been.
  if (!catalog && !switchable && !handable) {
    if (!account) return null
    return (
      <span title={`This session is signed in as the "${account}" account`} className={BADGE}>
        {icon}
        {account}
      </span>
    )
  }

  const current = catalog ? selectedModel(catalog, model) : null
  const level = catalog ? selectedEffort(catalog, effort) : null
  const effortOn = Boolean(current?.effort && catalog && catalog.effortLevels.length > 0)
  const effortName = catalog && level ? labelFor(catalog, level) : null
  const models = catalog?.models ?? []
  // Past the first few, models fold away, unless there would be only one to hide, or the chosen
  // one is among them.
  const folds = models.length > FEATURED + 1
  const featured = folds ? models.slice(0, FEATURED) : models
  const older = folds ? models.slice(FEATURED) : []
  const showOlder = olderOpen || older.some((option) => option.value === current?.value)

  return (
    <DropdownMenu
      onOpenChange={(open) => {
        if (!open) setAccountsOpen(false)
      }}
    >
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          title="Model, effort and account"
          className="ml-auto flex cursor-pointer appearance-none items-center gap-[7px] rounded-lg border-none bg-[var(--soromi-bg-hover)] px-2.5 py-1 font-medium text-[12px] text-[var(--soromi-text-dim)] hover:text-[var(--soromi-text)] data-[state=open]:text-[var(--soromi-text)]"
        >
          {icon}
          {current && <span>{current.label}</span>}
          {effortOn && effortName && (
            <span className="font-normal text-[var(--soromi-text-faint)]">{effortName}</span>
          )}
          {account && (
            <>
              {current && <span className="text-[var(--soromi-text-ghost)]">·</span>}
              <span className="font-normal text-[var(--soromi-text-faint)]">{account}</span>
            </>
          )}
          <ChevronDown className="h-3 w-3 opacity-60" />
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent
        side="top"
        align="end"
        sideOffset={8}
        className="w-80 overflow-hidden p-0"
      >
        {/* Account */}
        {(switchable || handable || account) && (
          <div className="border-[var(--soromi-border-subtle)] border-b p-1.5">
            {switchable ? (
              <DropdownMenuItem
                onSelect={(event) => {
                  event.preventDefault()
                  setAccountsOpen((open) => !open)
                }}
                aria-expanded={accountsOpen}
                className={ROW}
              >
                <span className={cn(SECTION_LABEL, 'flex-1')}>Account</span>
                {icon}
                <span className="text-[13px] text-[var(--soromi-text)]">{account}</span>
                <ChevronDown
                  className={cn(
                    'h-3 w-3 text-[var(--soromi-text-faint)] transition-transform',
                    accountsOpen && 'rotate-180',
                  )}
                />
              </DropdownMenuItem>
            ) : (
              <div className={cn(ROW, 'cursor-default')}>
                <span className={cn(SECTION_LABEL, 'flex-1')}>Account</span>
                {icon}
                <span className="text-[13px] text-[var(--soromi-text)]">{account}</span>
              </div>
            )}
            {switchable &&
              accountsOpen &&
              otherAgents.map((option) => (
                <DropdownMenuItem
                  key={agentOptionKey(option.agent, option.account)}
                  onSelect={() => onAgent?.(option.agent, option.account)}
                  className={cn(ROW, 'pl-5 text-[var(--soromi-text-dim)]')}
                >
                  <ProviderIcon provider={option.agent} size={14} />
                  <span className="min-w-0 flex-1 truncate">
                    {option.label} · {option.accountLabel}
                  </span>
                  <span className="flex-none text-[11px] text-[var(--soromi-text-faint)]">
                    new conversation
                  </span>
                </DropdownMenuItem>
              ))}
            {handable && (
              <DropdownMenuItem
                onSelect={() => setHandingOver(true)}
                className={cn(ROW, 'text-[var(--soromi-text-dim)]')}
              >
                <HandGlyph />
                <span className="min-w-0 flex-1 truncate">Hand over to another account…</span>
              </DropdownMenuItem>
            )}
          </div>
        )}

        {/* Models */}
        {catalog && current && (
          <div className="max-h-[300px] overflow-y-auto p-1.5">
            {[...featured, ...(showOlder ? older : [])].map((option) => (
              <DropdownMenuItem
                key={option.label}
                onSelect={(event) => {
                  event.preventDefault()
                  // Keep the current effort for models that take one; clear it otherwise.
                  onModel?.(option.value, option.effort ? effort : null)
                }}
                className={ROW}
              >
                <span className="min-w-0 flex-1 truncate">
                  <span className="text-[var(--soromi-text)]">{option.label}</span>
                  <span className="ml-2 text-[12px] text-[var(--soromi-text-faint)]">
                    {(option.value === null && defaultModelLine(catalog, savedModel)) ||
                      option.description}
                  </span>
                </span>
                {option.value === current.value && (
                  <Check className="h-3.5 w-3.5 flex-none text-[var(--soromi-accent)]" />
                )}
              </DropdownMenuItem>
            ))}
            {older.length > 0 && (
              <DropdownMenuItem
                onSelect={(event) => {
                  event.preventDefault()
                  setOlderOpen((open) => !open)
                }}
                className={cn(ROW, 'justify-between text-[12.5px] text-[var(--soromi-text-faint)]')}
              >
                <span>{showOlder ? 'Fewer models' : `Older models (${older.length})`}</span>
                <ChevronDown
                  className={cn('h-3 w-3 transition-transform', showOlder && 'rotate-180')}
                />
              </DropdownMenuItem>
            )}
          </div>
        )}

        {/* Effort */}
        {catalog && current && effortOn && level && (
          <EffortSlider
            levels={catalog.effortLevels}
            level={level}
            label={(one) => labelFor(catalog, one)}
            onPick={(one) => onModel?.(current.value, one)}
          />
        )}
      </DropdownMenuContent>
      {handable && agent && (
        <HandOverDialog
          open={handingOver}
          onOpenChange={setHandingOver}
          agentLabel={agentLabel(agent)}
          account={account}
          options={otherAccounts}
          onHandOver={(to, keep) => onHandOver?.(to, keep)}
        />
      )}
    </DropdownMenu>
  )
}

/** Two arrows passing: a conversation handed from one account to another. */
function HandGlyph() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 8h13M14 5l3 3-3 3" />
      <path d="M20 16H7M10 13l-3 3 3 3" />
    </svg>
  )
}

/** The effort ladder as a slider: a track filled up to the chosen level, a dot per level, their
 * names underneath. Plain buttons, so a pick leaves the menu open. */
function EffortSlider({
  levels,
  level,
  label,
  onPick,
}: {
  levels: string[]
  level: string
  label: (level: string) => string
  onPick: (level: string) => void
}) {
  const at = Math.max(0, levels.indexOf(level))
  const span = Math.max(1, levels.length - 1)
  const left = (index: number) => `${(index / span) * 100}%`

  return (
    <div className="border-[var(--soromi-border-subtle)] border-t px-4 pt-3 pb-3.5">
      <div className="mb-2 flex items-baseline justify-between">
        <span className={SECTION_LABEL}>Effort</span>
        <span className="text-[12.5px] text-[var(--soromi-text)]">{label(level)}</span>
      </div>
      <div className="relative mx-1.5 mt-1 h-[22px]">
        <span className="absolute inset-x-0 top-[10px] h-[3px] rounded-[2px] bg-[var(--soromi-border)]" />
        <span
          className="absolute top-[10px] left-0 h-[3px] rounded-[2px] bg-[var(--soromi-accent)]"
          style={{ width: left(at) }}
        />
        {levels.map((one, index) => {
          const on = index === at
          const reached = index <= at
          return (
            <button
              key={one}
              type="button"
              aria-label={label(one)}
              aria-pressed={on}
              onClick={() => onPick(one)}
              className="-translate-x-1/2 absolute top-0 flex h-[22px] w-[22px] cursor-pointer appearance-none items-center justify-center border-none bg-transparent p-0"
              style={{ left: left(index) }}
            >
              <span
                className={cn(
                  'rounded-full transition-[width,height]',
                  on ? 'h-3.5 w-3.5' : 'h-2 w-2',
                  reached ? 'bg-[var(--soromi-accent)]' : 'bg-[var(--soromi-border-strong)]',
                )}
                style={
                  on
                    ? {
                        boxShadow:
                          '0 0 0 4px color-mix(in srgb, var(--soromi-accent) 22%, transparent)',
                      }
                    : undefined
                }
              />
            </button>
          )
        })}
      </div>
      <div className="relative mx-1.5 mt-1.5 h-4">
        {levels.map((one, index) => (
          <button
            key={one}
            type="button"
            tabIndex={-1}
            onClick={() => onPick(one)}
            className={cn(
              'absolute cursor-pointer appearance-none whitespace-nowrap border-none bg-transparent p-0 text-[11px]',
              index === at ? 'text-[var(--soromi-text)]' : 'text-[var(--soromi-text-faint)]',
              index === 0
                ? 'translate-x-0'
                : index === levels.length - 1
                  ? '-translate-x-full'
                  : '-translate-x-1/2',
            )}
            style={{ left: left(index) }}
          >
            {label(one)}
          </button>
        ))}
      </div>
    </div>
  )
}
