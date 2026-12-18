import { type DragEvent, type ReactNode, useEffect, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'

//Packages
import {
  WORKSPACE_COLORS,
  agentLabel,
  basename,
  createSpaceMessage,
  freeColor,
  isSignedIn,
  loginsToCheck,
  newAgentAccounts,
  newAgentRows,
  newWorkspaceLacks,
  tint,
  useClientStore,
  useTransport,
  withNewAgent,
  workspaceInitials,
} from '@soromi/client'
import type { NewAgents } from '@soromi/client'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  ProviderIcon,
  Switch,
  cn,
} from '@soromi/ui'

//Store
import { useAppStore } from '@/stores/app-store'

//Utils
import { droppedFolders, pickFolder, takesDrops } from '@/lib/host'

//Constants
import { isDesktop } from '@/config'

//Icons
import CheckSvg from '@/assets/icons/check.svg?react'
import PlusSvg from '@/assets/icons/plus.svg?react'

//Components
import { Ambient } from '@/shared/ambient'
import { SoromiMark } from '@/shared/soromi-mark'
import { OverlayShell } from '@/shared/overlay-shell'
import { AccountTile, Chevron, GroupLabel } from '@/features/settings/layout'

const CARD = 'overflow-hidden rounded-[12px] border border-[var(--soromi-border)]'
const PANEL =
  'rounded-[12px] border border-[var(--soromi-border-panel)] bg-[var(--soromi-bg-terminal)]'

/** A new workspace as it is put together, and what it still lacks. */
function useNewWorkspace() {
  const transport = useTransport()
  const { error, setError, openSettingsAt } = useAppStore(
    useShallow((s) => ({
      error: s.error,
      setError: s.setError,
      openSettingsAt: s.openSettingsAt,
    })),
  )
  const profiles = useClientStore((s) => s.accounts)
  const workspaces = useClientStore((s) => s.workspaces)
  const status = useClientStore((s) => s.providerStatus)
  const [name, setName] = useState('')
  const [picked, setColor] = useState<string | null>(null)
  const [folders, setFolders] = useState<string[]>([])
  const [agents, setAgents] = useState<NewAgents>({})

  useEffect(() => {
    transport.send({ type: 'list-accounts' })
  }, [transport])
  const logins = JSON.stringify(
    loginsToCheck(profiles).map(({ agent, configDir }) => [agent, configDir]),
  )
  useEffect(() => {
    for (const [provider, configDir] of JSON.parse(logins) as [string, string][]) {
      transport.send({ type: 'check-provider', provider, configDir })
    }
  }, [transport, logins])

  // A color no other workspace has, until one is picked.
  const color = picked ?? freeColor(workspaces)
  const signedIn = (agent: string, account: string) => isSignedIn(profiles, status, agent, account)
  const listed = newAgentRows(profiles, status, agents)
  const setAgent = (agent: string, change: { on?: boolean; account?: string }) =>
    setAgents((now) => withNewAgent(listed, now, agent, change))
  const on = newAgentAccounts(listed)
  const title = name.trim()
  const lacks = newWorkspaceLacks({ name, folders, accounts: on }, workspaces)

  const addFolders = (paths: string[]) => {
    const clean = paths.map((path) => path.trim()).filter(Boolean)
    setFolders((now) => [...new Set([...now, ...clean])])
    // Named after its first folder until it is named.
    const [firstPath] = clean
    if (!title && folders.length === 0 && firstPath) setName(basename(firstPath))
  }
  const create = () => {
    const [lead] = on
    if (lacks || !lead) return
    setError(null)
    const message = createSpaceMessage({
      name: title,
      folders,
      agent: lead.agent,
      account: lead.id,
      accounts: on,
      color,
    })
    if (message) transport.send(message)
  }
  const importFile = async () => {
    const dir = isDesktop
      ? await pickFolder('Pick the folder with the soromi.space.json')
      : folders[0]
    if (!dir) return
    setError(null)
    transport.send({ type: 'open-workspace', dir })
  }

  return {
    error,
    name,
    setName,
    color,
    setColor,
    folders,
    addFolders,
    removeFolder: (path: string) => setFolders((now) => now.filter((one) => one !== path)),
    agents: listed,
    setAgent,
    signedIn,
    newAccount: (agent: string) => openSettingsAt({ section: 'accounts', addAccount: agent }),
    names: workspaces.map((workspace) => workspace.name),
    lacks,
    create,
    importFile,
    canImport: isDesktop || folders.length > 0,
  }
}

type NewWorkspace = ReturnType<typeof useNewWorkspace>

function Fields({ space }: { space: NewWorkspace }) {
  const title = space.name.trim()
  return (
    <div className="flex flex-col gap-9">
      <div className="flex flex-col gap-3">
        <GroupLabel>Name</GroupLabel>
        <div className="flex items-center gap-3">
          <span
            aria-hidden
            className="flex h-[42px] w-[42px] flex-none items-center justify-center rounded-[11px] font-semibold text-[14px]"
            style={{ background: tint(space.color, 20), color: space.color }}
          >
            {title ? workspaceInitials(title, space.names) : '?'}
          </span>
          <input
            value={space.name}
            onChange={(event) => space.setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') space.create()
            }}
            aria-label="Workspace name"
            placeholder="e.g. Bookr - Paywall"
            className="h-[42px] min-w-0 flex-1 rounded-[10px] border border-[var(--soromi-border)] bg-transparent px-3.5 text-[14.5px] text-[var(--soromi-text)] outline-none placeholder:text-[var(--soromi-text-ghost)] focus:border-[var(--soromi-accent)]"
          />
        </div>
        <div className="flex gap-2 pl-[54px]">
          {WORKSPACE_COLORS.map(({ hex, label }) => (
            <button
              key={hex}
              type="button"
              aria-pressed={space.color === hex}
              aria-label={label}
              title={label}
              onClick={() => space.setColor(hex)}
              className="h-5 w-5 cursor-pointer appearance-none rounded-full border-none p-0 transition-transform hover:scale-[1.08]"
              style={{
                background: hex,
                boxShadow:
                  space.color === hex
                    ? `0 0 0 2px var(--soromi-bg-terminal), 0 0 0 4px ${hex}`
                    : undefined,
              }}
            />
          ))}
        </div>
      </div>

      <Folders space={space} />

      <div className="flex flex-col gap-3">
        <GroupLabel>Agents</GroupLabel>
        <div className={cn(CARD, 'divide-y divide-[var(--soromi-border-subtle)]')}>
          {space.agents.map((row) => (
            <AgentRow key={row.agent} row={row} space={space} />
          ))}
        </div>
        <p className="m-0 px-1 text-[13px] text-[var(--soromi-text-muted)]">
          Integrations come with the account. You can add more agents or accounts later in workspace
          settings.
        </p>
      </div>

      {space.error && (
        <div
          role="alert"
          className="rounded-[10px] bg-[color-mix(in_srgb,var(--soromi-danger)_14%,transparent)] px-3.5 py-2.5 text-[12.5px] text-[var(--soromi-danger)]"
        >
          {space.error}
        </div>
      )}
    </div>
  )
}

/** The folders it is made of: picked, dropped here, or (where neither can be) written. */
function Folders({ space }: { space: NewWorkspace }) {
  const [over, setOver] = useState(false)
  const [written, setWritten] = useState('')
  const add = async () => {
    const path = await pickFolder('Pick a work folder')
    if (path) space.addFolders([path])
  }
  const write = () => {
    if (!written.trim()) return
    space.addFolders([written])
    setWritten('')
  }
  const drop = takesDrops
    ? {
        onDragOver: (event: DragEvent) => {
          event.preventDefault()
          setOver(true)
        },
        onDragLeave: () => setOver(false),
        onDrop: (event: DragEvent) => {
          event.preventDefault()
          setOver(false)
          space.addFolders(droppedFolders(event.dataTransfer))
        },
      }
    : {}
  return (
    <div className="flex flex-col gap-3">
      <GroupLabel>Folders</GroupLabel>
      <div
        {...drop}
        className={cn(
          CARD,
          'divide-y divide-[var(--soromi-border-subtle)] transition-colors',
          over && 'border-[var(--soromi-accent)]',
        )}
      >
        {space.folders.map((path) => {
          const name = basename(path)
          const parent = path
            .slice(0, path.length - name.length)
            .replace(/^\/(Users|home)\/[^/]+/, '~')
          return (
            <div key={path} className="flex items-center gap-3 px-4 py-3">
              <FolderIcon />
              <div className="min-w-0 flex-1 leading-[1.4]" title={path}>
                <div className="truncate text-[14px] text-[var(--soromi-text)]">{name}</div>
                <div className="truncate text-[12px] text-[var(--soromi-text-muted)] [font-family:var(--soromi-font-mono)]">
                  {parent}
                </div>
              </div>
              <button
                type="button"
                onClick={() => space.removeFolder(path)}
                aria-label={`Remove ${name}`}
                className="flex h-7 w-7 flex-none cursor-pointer appearance-none items-center justify-center rounded-[7px] border-none bg-transparent text-[var(--soromi-text-faint)] hover:bg-[var(--soromi-bg-hover)] hover:text-[var(--soromi-text)]"
              >
                <svg
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </div>
          )
        })}
        {isDesktop ? (
          <button
            type="button"
            onClick={add}
            className="flex w-full cursor-pointer appearance-none items-center gap-3 border-none bg-transparent px-4 py-3 text-left text-[14px] text-[var(--soromi-text)] hover:bg-[var(--soromi-bg-hover)]"
          >
            <PlusSvg width={13} height={13} />
            Add folder
            {takesDrops && (
              <span className="ml-auto text-[13px] text-[var(--soromi-text-faint)]">
                or drop folders here
              </span>
            )}
          </button>
        ) : (
          <form
            className="flex items-center gap-3 px-4 py-2"
            onSubmit={(event) => {
              event.preventDefault()
              write()
            }}
          >
            <PlusSvg width={13} height={13} className="flex-none" />
            <input
              value={written}
              onChange={(event) => setWritten(event.target.value)}
              aria-label="Folder"
              placeholder="/path/to/folder"
              spellCheck={false}
              className="h-8 min-w-0 flex-1 border-none bg-transparent text-[13px] text-[var(--soromi-text)] outline-none placeholder:text-[var(--soromi-text-ghost)] [font-family:var(--soromi-font-mono)]"
            />
            <button type="submit" className={BUTTON} disabled={!written.trim()}>
              Add
            </button>
          </form>
        )}
      </div>
    </div>
  )
}

/** An agent: whether the workspace has it, and the account it runs under there. */
function AgentRow({ row, space }: { row: NewWorkspace['agents'][number]; space: NewWorkspace }) {
  const label = agentLabel(row.agent)
  return (
    <div className="flex min-h-[48px] items-center gap-3 px-4 py-2">
      <span className={cn('flex flex-1 items-center gap-3', !row.on && 'opacity-55')}>
        <span className="flex w-5 justify-center text-[var(--soromi-text)]">
          <ProviderIcon provider={row.agent} size={18} />
        </span>
        <span className="text-[14.5px] text-[var(--soromi-text)]">{label}</span>
      </span>
      {row.account === undefined ? (
        <>
          <span className="text-[13px] text-[var(--soromi-text-muted)]">No account yet</span>
          <button
            type="button"
            className={BUTTON}
            onClick={() => space.newAccount(row.agent)}
            aria-label={`New account for ${label}`}
          >
            New account
          </button>
        </>
      ) : (
        row.on && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={`Account for ${label}`}
                className="flex h-8 cursor-pointer appearance-none items-center gap-2 rounded-[9px] border border-[var(--soromi-border)] bg-transparent px-2 text-[13px] text-[var(--soromi-text)] hover:bg-[var(--soromi-bg-hover)]"
              >
                <AccountTile name={row.account} size={18} />
                {row.account}
                <Chevron className="rotate-90 text-[var(--soromi-text-faint)]" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-[210px]">
              {row.accounts.map((account) => (
                <DropdownMenuItem
                  key={account}
                  onSelect={() => space.setAgent(row.agent, { account })}
                  className="flex items-center gap-3"
                >
                  {account}
                  <span className="ml-auto text-[12px] text-[var(--soromi-amber-text)]">
                    {space.signedIn(row.agent, account) === false && 'Not signed in'}
                  </span>
                  {account === row.account && (
                    <CheckSvg width={13} height={13} className="text-[var(--soromi-accent)]" />
                  )}
                </DropdownMenuItem>
              ))}
              <DropdownMenuItem
                onSelect={() => space.newAccount(row.agent)}
                className="flex items-center gap-3 border-[var(--soromi-border-subtle)] border-t"
              >
                <PlusSvg width={12} height={12} />
                New account
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )
      )}
      <Switch
        checked={row.on}
        disabled={row.account === undefined}
        onCheckedChange={(on) => space.setAgent(row.agent, { on })}
        aria-label={`Use ${label}`}
      />
    </div>
  )
}

const BUTTON =
  'inline-flex h-8 flex-none cursor-pointer appearance-none items-center rounded-[8px] border border-[var(--soromi-border)] bg-transparent px-3 font-medium text-[12.5px] text-[var(--soromi-text-dim)] transition-colors hover:bg-[var(--soromi-bg-hover)] hover:text-[var(--soromi-text)] disabled:cursor-default disabled:opacity-50'

/** The bar under the form: importing one instead, what it still lacks, and making it. */
function Actions({ space, onCancel }: { space: NewWorkspace; onCancel?: () => void }) {
  return (
    <div
      className={cn(
        PANEL,
        'mx-2 mb-2 flex flex-none items-center gap-4 px-4 py-3 text-[13px] text-[var(--soromi-text-muted)]',
      )}
    >
      <button
        type="button"
        onClick={space.importFile}
        disabled={!space.canImport}
        className="flex cursor-pointer appearance-none items-center gap-2.5 border-none bg-transparent px-2 py-1 text-[13px] text-[var(--soromi-text-dim)] hover:text-[var(--soromi-text)] disabled:cursor-default disabled:opacity-50"
      >
        <svg
          width="13"
          height="13"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 4v11M7 11l5 5 5-5M5 20h14" />
        </svg>
        Import
        <span className="[font-family:var(--soromi-font-mono)]">soromi.space.json</span>
      </button>
      <span className="flex-1" />
      <span aria-live="polite">{space.lacks}</span>
      {onCancel && (
        <button type="button" onClick={onCancel} className={cn(BUTTON, 'h-9 px-4')}>
          Cancel
        </button>
      )}
      <button
        type="button"
        onClick={space.create}
        disabled={space.lacks !== null}
        className="h-9 cursor-pointer appearance-none rounded-[9px] border-none bg-[var(--soromi-accent)] px-[18px] font-semibold text-[13.5px] text-[var(--soromi-accent-on)] transition-colors hover:bg-[var(--soromi-accent-hover)] disabled:cursor-default disabled:opacity-45"
      >
        Create workspace
      </button>
    </div>
  )
}

function Heading({ mark, title }: { mark?: ReactNode; title: string }) {
  return (
    <header className="mb-10">
      {mark && <span className="mb-4 flex">{mark}</span>}
      <h1 className="m-0 font-medium text-[22px] text-[var(--soromi-text)] tracking-[-0.01em]">
        {title}
      </h1>
      <p className="m-0 mt-2 text-[14px] text-[var(--soromi-text-muted)] leading-[1.6]">
        A workspace groups the folders you work on with the agents that work on them. Nothing is
        written to your folders.
      </p>
    </header>
  )
}

/** Base view shown when there is no workspace yet (first run): a welcome, and the way to start. */
export function Welcome() {
  const space = useNewWorkspace()
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="relative min-h-0 flex-1 overflow-auto">
        <Ambient focus="top" />
        <div className="relative mx-auto max-w-[684px] px-8 pt-14 pb-16">
          <Heading title="Welcome to Soromi" mark={<SoromiMark width={24} height={21} />} />
          <Fields space={space} />
        </div>
      </div>
      <Actions space={space} />
    </div>
  )
}

/** Create-space as an overlay on top of a running workspace. */
export function CreateSpaceOverlay() {
  const popOverlay = useAppStore((s) => s.popOverlay)
  const space = useNewWorkspace()
  return (
    <OverlayShell
      title="Back"
      footer={<Actions space={space} onCancel={popOverlay} />}
      extra={
        <button
          type="button"
          onClick={popOverlay}
          aria-label="Close"
          className="flex h-[30px] w-[30px] cursor-pointer appearance-none items-center justify-center rounded-lg border-none bg-transparent text-[var(--soromi-text-faint)] hover:bg-[var(--soromi-bg-hover)] hover:text-[var(--soromi-text)]"
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      }
    >
      <div className={cn(PANEL, 'mx-2 mb-2 min-h-0 flex-1 overflow-auto')}>
        <div className="mx-auto max-w-[684px] px-8 pt-12 pb-16">
          <Heading title="New workspace" />
          <Fields space={space} />
        </div>
      </div>
    </OverlayShell>
  )
}

function FolderIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="flex-none text-[var(--soromi-text-muted)]"
    >
      <path d="M3 8a2 2 0 0 1 2-2h3.5l2 2H19a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    </svg>
  )
}
