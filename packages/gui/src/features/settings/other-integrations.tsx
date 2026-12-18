import { useState } from 'react'

//Packages
import { groupIntegrations, integrationDetail, integrationStatusLabel } from '@soromi/client'
import { cn } from '@soromi/ui'

//Components
import { IntegrationDetails } from './integration-details'
import { IntegrationTile } from './integration-tile'
import { Badge, Chevron } from './layout'

//Types
import type { Integration } from '@soromi/protocol'

const HINTS: Partial<Record<Integration['scope'], string>> = {
  project:
    'These work only in sessions in that folder; one from a shared .mcp.json, below it too. Change them in the file each is kept in.',
  connector: 'These come with the claude.ai account this is signed in to, and are managed there.',
  plugin: 'These come with plugins the agent has installed.',
}

/** What an account's agents also have without it being the account's: from projects, claude.ai and
 * plugins. Only to look at, so folded away until asked for. */
export function OtherIntegrations({ items }: { items: Integration[] }) {
  const [open, setOpen] = useState<string | null>(null)
  const [shown, setShown] = useState<string | null>(null)
  const details = items.find((item) => item.id === shown)
  return (
    <>
      {groupIntegrations(items).map((group) => {
        const on = open === group.scope
        return (
          <div
            key={group.scope}
            className="overflow-hidden rounded-[12px] border border-[var(--soromi-border)]"
          >
            <button
              type="button"
              aria-expanded={on}
              onClick={() => setOpen(on ? null : group.scope)}
              className="flex w-full cursor-pointer appearance-none items-center gap-2 border-none bg-transparent px-[18px] py-3 text-left text-[13px] text-[var(--soromi-text-dim)] hover:bg-[var(--soromi-bg-hover)]"
            >
              <Chevron className={cn('transition-transform', on && 'rotate-90')} />
              {group.label}
              <span className="text-[12px] text-[var(--soromi-text-muted)]">
                {group.items.length}
              </span>
            </button>
            {on && (
              <div className="border-[var(--soromi-border-subtle)] border-t py-1.5">
                {group.items.map((item) => {
                  const badge = integrationStatusLabel(item)
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setShown(item.id)}
                      className="flex w-full cursor-pointer appearance-none items-center gap-3 border-none bg-transparent px-[18px] py-2 text-left hover:bg-[var(--soromi-bg-hover)]"
                    >
                      <IntegrationTile item={item} size={26} />
                      <span className="truncate text-[13.5px] text-[var(--soromi-text)]">
                        {item.name}
                      </span>
                      {badge && <Badge {...badge} />}
                      <span className="min-w-0 flex-1 truncate text-right text-[12.5px] text-[var(--soromi-text-muted)]">
                        {item.project ?? integrationDetail(item)}
                      </span>
                    </button>
                  )
                })}
                <p className="m-0 px-[18px] pt-1.5 pb-1 text-[12px] text-[var(--soromi-text-faint)] leading-[1.5]">
                  {HINTS[group.scope]}
                </p>
              </div>
            )}
          </div>
        )
      })}
      {details && <IntegrationDetails item={details} onClose={() => setShown(null)} />}
    </>
  )
}
