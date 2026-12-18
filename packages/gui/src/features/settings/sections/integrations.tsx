import { useState } from 'react'

//Packages
import {
  type DirectoryEntry,
  type IntegrationPreset,
  availableIntegrations,
  directoryLine,
  integrationDirectory,
  integrationPreset,
  matchesSearch,
  needsAttention,
} from '@soromi/client'
import { cn } from '@soromi/ui'

//Icons
import PlusSvg from '@/assets/icons/plus.svg?react'

//Components
import { AddIntegrationDialog } from '../add-integration-dialog'
import { IntegrationPage } from '../integration-page'
import { IntegrationTile } from '../integration-tile'
import { Chevron, ErrorNote, SETTINGS_BUTTON, SettingsPage, WarnDot } from '../layout'
import { useIntegrationLists, useIntegrations } from '../use-integrations'

//Types
import type { SettingsTarget } from '@/stores/app-store'

/** Where one of the person's own starts: connected to more accounts from its page after. */
const CUSTOM_LOGIN = { agent: 'claude', account: 'personal' }

/**
 * Settings › Integrations: the MCP servers the accounts' agents can use, each once however many
 * accounts have it, and the known ones none has yet. Opened, the accounts one is connected to.
 * They are kept in each agent's own config for the account, so its sessions, chat and terminal
 * alike, pick them up.
 */
export function IntegrationsSection({
  at,
  onGo,
}: {
  at: SettingsTarget
  onGo: (target: SettingsTarget) => void
}) {
  const { profiles, lists, logins } = useIntegrationLists()
  const integrations = useIntegrations()
  const [tab, setTab] = useState<'connected' | 'available'>('connected')
  const [search, setSearch] = useState('')
  const [adding, setAdding] = useState(false)

  const directory = integrationDirectory(profiles, lists)
  const available = availableIntegrations(directory)
  const entry = directory.find((one) => one.key === at.integration)
  const preset = at.integration ? integrationPreset(at.integration) : undefined
  const open = (key: string) => onGo({ section: 'integrations', integration: key })
  const loading = logins.some(({ agent, account }) => !lists[`${agent}/${account}`])
  const problems = [
    ...new Set(
      logins.flatMap(({ agent, account }) => {
        const { error, note } = lists[`${agent}/${account}`] ?? {}
        return [error, note].filter((text) => text !== undefined)
      }),
    ),
  ]

  if (entry || preset) {
    return (
      <IntegrationPage
        key={at.integration}
        entry={entry}
        preset={entry?.preset ?? preset}
        integrations={integrations}
        problems={problems}
        onBack={() => onGo({ section: 'integrations' })}
      />
    )
  }

  const connected = directory.filter((one) =>
    matchesSearch(
      search,
      one.name,
      one.preset?.blurb ?? '',
      ...one.connections.map((c) => c.item.name),
    ),
  )
  const offered = available.filter((one) => matchesSearch(search, one.name, one.blurb))
  const shown = tab === 'connected' ? connected.length : offered.length

  return (
    <SettingsPage
      title="Integrations"
      description="Tools your agents can use, like Linear or GitHub. Connect one to an account and every workspace using that account gets it."
      action={
        <button
          type="button"
          className={cn(SETTINGS_BUTTON, 'h-9')}
          onClick={() => setAdding(true)}
        >
          <PlusSvg width={13} height={13} />
          Add custom
        </button>
      }
    >
      <div className="flex flex-col gap-[18px]">
        <div className="flex items-end justify-between gap-4 border-[var(--soromi-border-subtle)] border-b">
          <div role="tablist" aria-label="Integrations" className="flex gap-[22px]">
            <Tab
              label="Connected"
              count={directory.length}
              warn={directory.some((one) => one.connections.some((c) => needsAttention(c.item)))}
              on={tab === 'connected'}
              onPick={() => setTab('connected')}
            />
            <Tab
              label="Available"
              count={available.length}
              on={tab === 'available'}
              onPick={() => setTab('available')}
            />
          </div>
          <label className="relative mb-2 flex w-[240px] items-center">
            <span className="sr-only">Search integrations</span>
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
              className="absolute left-3 text-[var(--soromi-text-faint)]"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.5-3.5" />
            </svg>
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search"
              className="h-8 w-full rounded-[9px] border border-[var(--soromi-border)] bg-transparent pr-3 pl-8 text-[13px] text-[var(--soromi-text)] outline-none placeholder:text-[var(--soromi-text-muted)] focus:border-[var(--soromi-accent)]"
            />
          </label>
        </div>

        {[...integrations.addErrors, ...problems].map((problem) => (
          <ErrorNote key={problem}>{problem}</ErrorNote>
        ))}

        {tab === 'connected' && connected.length > 0 && (
          <div className="grid grid-cols-2 gap-2.5">
            {connected.map((one) => (
              <ConnectedCard key={one.key} entry={one} onOpen={() => open(one.key)} />
            ))}
          </div>
        )}
        {tab === 'available' && offered.length > 0 && (
          <div className="grid grid-cols-3 gap-2.5">
            {offered.map((one) => (
              <AvailableCard key={one.id} preset={one} onOpen={() => open(one.id)} />
            ))}
          </div>
        )}
        {shown === 0 && (
          <p className="m-0 py-8 text-center text-[13px] text-[var(--soromi-text-muted)]">
            {search.trim()
              ? `Nothing here matches "${search.trim()}". You can add it as a custom integration.`
              : tab === 'available'
                ? 'Everything in the catalog is connected.'
                : loading
                  ? 'Asking your agents…'
                  : 'Nothing connected yet. Pick one from Available.'}
          </p>
        )}
      </div>

      <AddIntegrationDialog
        open={adding}
        onOpenChange={setAdding}
        agent={CUSTOM_LOGIN.agent}
        existing={(lists['claude/personal']?.items ?? [])
          .filter((item) => item.scope === 'account')
          .map((item) => item.name)}
        onAdd={(name, spec, signIn) => integrations.add(CUSTOM_LOGIN, name, spec, signIn)}
      />
    </SettingsPage>
  )
}

function Tab({
  label,
  count,
  warn,
  on,
  onPick,
}: {
  label: string
  count: number
  warn?: boolean
  on: boolean
  onPick: () => void
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={on}
      onClick={onPick}
      className={cn(
        '-mb-px flex cursor-pointer appearance-none items-center gap-2 border-0 border-b-2 bg-transparent px-0 pt-0 pb-3 text-[14px] transition-colors',
        on
          ? 'border-[var(--soromi-accent)] text-[var(--soromi-text)]'
          : 'border-transparent text-[var(--soromi-text-muted)] hover:text-[var(--soromi-text)]',
      )}
    >
      {label}
      <span className="rounded-full bg-[var(--soromi-bg-hover)] px-[7px] text-[11.5px] text-[var(--soromi-text-muted)]">
        {count}
      </span>
      {warn && <WarnDot />}
    </button>
  )
}

const CARD =
  'cursor-pointer appearance-none rounded-[12px] border border-[var(--soromi-border)] bg-transparent text-left transition-colors hover:border-[var(--soromi-border-strong)] hover:bg-[var(--soromi-bg-hover)]'

function ConnectedCard({ entry, onOpen }: { entry: DirectoryEntry; onOpen: () => void }) {
  const line = directoryLine(entry)
  return (
    <button type="button" onClick={onOpen} className={cn(CARD, 'flex items-center gap-3.5 p-4')}>
      <IntegrationTile item={entry.sample} size={36} />
      <span className="min-w-0 flex-1 leading-[1.4]">
        <span className="block truncate text-[14px] text-[var(--soromi-text)]">{entry.name}</span>
        <span
          className={cn(
            'flex items-center gap-2 text-[13px]',
            line.warn ? 'text-[var(--soromi-amber-text)]' : 'text-[var(--soromi-text-muted)]',
          )}
        >
          {line.warn && <WarnDot />}
          <span className="truncate">{line.text}</span>
        </span>
      </span>
      <Chevron className="text-[var(--soromi-text-faint)]" />
    </button>
  )
}

function AvailableCard({ preset, onOpen }: { preset: IntegrationPreset; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className={cn(CARD, 'flex flex-col gap-3 p-3.5')}>
      <IntegrationTile item={{ name: preset.id }} size={34} />
      <span className="leading-[1.35]">
        <span className="block text-[14px] text-[var(--soromi-text)]">{preset.name}</span>
        <span className="block text-[12.5px] text-[var(--soromi-text-muted)]">{preset.blurb}</span>
      </span>
    </button>
  )
}
