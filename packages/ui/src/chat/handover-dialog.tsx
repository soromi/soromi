import { useEffect, useState } from 'react'

//Components
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../components/ui/dialog'

//Utils
import { cn } from '../lib/utils'

//Types
import type { AgentOption } from '@soromi/core'

const CHOICE =
  'flex w-full cursor-pointer appearance-none items-center gap-3 rounded-[10px] border bg-transparent px-3 py-2.5 text-left transition-colors'
const CHOICE_ON =
  'border-[var(--soromi-accent-border)] bg-[color-mix(in_srgb,var(--soromi-accent)_8%,transparent)]'
const CHOICE_OFF = 'border-[var(--soromi-border)] hover:border-[var(--soromi-border-strong)]'
const BUTTON =
  'inline-flex h-8 cursor-pointer appearance-none items-center rounded-[8px] px-3 font-medium text-[12.5px] transition-colors disabled:cursor-default disabled:opacity-50'

/**
 * Hands a chat's conversation over to another of the workspace's accounts for the same agent:
 * where to, and whether this chat moves there or stays while a copy opens as a chat of its own.
 * Everything said so far is copied into the account picked, replacing any copy it has, so doing it
 * again later always leaves the latest there.
 */
export function HandOverDialog({
  open,
  onOpenChange,
  agentLabel,
  account,
  options,
  onHandOver,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The agent's display name (`Claude`). */
  agentLabel: string
  /** The account the chat runs under now. */
  account?: string
  /** The other accounts the workspace binds for this agent. */
  options: AgentOption[]
  onHandOver: (account: string, keep: boolean) => void
}) {
  const [to, setTo] = useState<string | undefined>(options[0]?.account)
  const [keep, setKeep] = useState(false)
  // Each opening starts from the first other account, moving.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset on open only.
  useEffect(() => {
    if (open) {
      setTo(options[0]?.account)
      setKeep(false)
    }
  }, [open])

  const destination = options.find((option) => option.account === to)
  const name = destination?.accountLabel ?? to ?? '…'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[420px] gap-0 rounded-[16px] border-[var(--soromi-border)] bg-[var(--soromi-bg-sidebar)] p-0 [box-shadow:var(--soromi-shadow-float)]">
        <div className="px-6 pt-6 pb-2">
          <DialogTitle className="font-semibold text-[16px] text-[var(--soromi-text)]">
            Hand this conversation over
          </DialogTitle>
          <DialogDescription className="mt-1.5 text-[13px] text-[var(--soromi-text-faint)] leading-[1.55]">
            Everything said so far is copied into the {agentLabel} account you pick
            {account ? `, from "${account}"` : ''}, and the conversation goes on there. Handing it
            over again later replaces that account's copy with the latest.
          </DialogDescription>
        </div>

        <div className="flex flex-col gap-2 px-6 pt-3">
          <div className="font-semibold text-[10.5px] text-[var(--soromi-text-faint)] uppercase tracking-[0.09em]">
            To
          </div>
          {options.map((option) => {
            const on = option.account === to
            return (
              <button
                key={option.account ?? option.accountLabel}
                type="button"
                aria-pressed={on}
                onClick={() => setTo(option.account)}
                className={cn(CHOICE, on ? CHOICE_ON : CHOICE_OFF)}
              >
                <span
                  className={cn(
                    'h-3.5 w-3.5 flex-none rounded-full border',
                    on
                      ? 'border-[var(--soromi-accent)] bg-[var(--soromi-accent)] shadow-[inset_0_0_0_3px_var(--soromi-bg-sidebar)]'
                      : 'border-[var(--soromi-border-strong)]',
                  )}
                />
                <span className="text-[13px] text-[var(--soromi-text)]">{option.accountLabel}</span>
              </button>
            )
          })}
        </div>

        <div className="flex flex-col gap-2 px-6 pt-4">
          <div className="font-semibold text-[10.5px] text-[var(--soromi-text-faint)] uppercase tracking-[0.09em]">
            And this chat
          </div>
          {[
            { keep: false, title: 'Moves there', hint: `This chat carries on under "${name}".` },
            {
              keep: true,
              title: 'Stays here',
              hint: `A copy opens as a chat of its own under "${name}"; this one is left as it is.`,
            },
          ].map((choice) => {
            const on = keep === choice.keep
            return (
              <button
                key={String(choice.keep)}
                type="button"
                aria-pressed={on}
                onClick={() => setKeep(choice.keep)}
                className={cn(CHOICE, on ? CHOICE_ON : CHOICE_OFF)}
              >
                <span
                  className={cn(
                    'mt-0.5 h-3.5 w-3.5 flex-none self-start rounded-full border',
                    on
                      ? 'border-[var(--soromi-accent)] bg-[var(--soromi-accent)] shadow-[inset_0_0_0_3px_var(--soromi-bg-sidebar)]'
                      : 'border-[var(--soromi-border-strong)]',
                  )}
                />
                <span className="min-w-0 leading-[1.4]">
                  <span className="block text-[13px] text-[var(--soromi-text)]">
                    {choice.title}
                  </span>
                  <span className="block text-[12px] text-[var(--soromi-text-faint)]">
                    {choice.hint}
                  </span>
                </span>
              </button>
            )
          })}
        </div>

        <div className="flex justify-end gap-2 px-6 pt-5 pb-6">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className={cn(
              BUTTON,
              'border border-[var(--soromi-border)] bg-transparent text-[var(--soromi-text-dim)] hover:bg-[var(--soromi-bg-hover)] hover:text-[var(--soromi-text)]',
            )}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!to}
            onClick={() => {
              if (to) onHandOver(to, keep)
              onOpenChange(false)
            }}
            className={cn(
              BUTTON,
              'border-none bg-[var(--soromi-accent)] font-semibold text-[var(--soromi-accent-on)] hover:bg-[var(--soromi-accent-hover)]',
            )}
          >
            Hand over
          </button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
