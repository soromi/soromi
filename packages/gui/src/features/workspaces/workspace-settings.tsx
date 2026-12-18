import { useEffect, useMemo, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'

//Packages
import { useClientStore, useTransport, workspaceInitials } from '@soromi/client'
import {
  ConfirmDialog,
  DotField,
  Input,
  PREVIEW_FIELD,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  Textarea,
} from '@soromi/ui'

//Store
import { useAppStore } from '@/stores/app-store'

//Utils
import {
  WORKSPACE_COLORS,
  basename,
  tint,
  updateSpaceMessage,
  workspaceColor,
} from '@soromi/client'
import { pickFolder } from '@/lib/host'

//Constants
import { PROVIDERS } from '@/config/providers'

//Components
import { OverlayNav, OverlayNavItem, OverlayShell } from '@/shared/overlay-shell'
import { ProviderIcon } from '@/shared/provider-icon'
import { NavIntegrationsIcon } from '@/features/settings/nav-icons'
import { AgentIcon, FolderIcon, InstructionsIcon, SlidersIcon, WarningIcon } from './settings-icons'
import { WorkspaceIntegrations } from './workspace-integrations'

/** A section title (small uppercase label). */
const H2 =
  'm-0 font-semibold text-[11px] text-[var(--soromi-text-muted)] uppercase tracking-[0.1em]'
/** The section header row. */
const SECTION_HEAD = 'mt-11 mb-3 flex items-baseline justify-between'
/** A bordered content card. */
const CARD = 'overflow-hidden rounded-[12px] border border-[var(--soromi-border)]'
/** A row inside a card (folder / notification). */
const FOLDER_ROW =
  'flex items-center justify-between gap-3 border-[var(--soromi-border-subtle)] border-b px-4 py-[13px]'
/** Truncating monospace text (folder names, the export filename). */
const MONO =
  'overflow-hidden text-ellipsis whitespace-nowrap text-[13px] text-[var(--soromi-text-dim)] [font-family:var(--soromi-font-mono)]'
/** The secondary caption under a row / section. */
const FOLDER_PATH =
  'overflow-hidden text-ellipsis whitespace-nowrap text-[11.5px] text-[var(--soromi-text-faint)]'
/** A page's title, and the line under it. */
const PAGE_TITLE = 'm-0 mb-5 font-medium text-[22px] text-[var(--soromi-text)] tracking-[-0.01em]'
const PAGE_HINT = 'm-0 -mt-2 mb-5 text-[14px] text-[var(--soromi-text-muted)] leading-[1.6]'
/** The muted help paragraph. */
const HELP = 'mt-[11px] mb-0 text-[12.5px] text-[var(--soromi-text-faint)] leading-[1.55]'

const NAV = [
  { id: 'general', label: 'General', icon: <SlidersIcon /> },
  { id: 'folders', label: 'Folders', icon: <FolderIcon /> },
  { id: 'agents', label: 'Agent accounts', icon: <AgentIcon /> },
  { id: 'integrations', label: 'Integrations', icon: <NavIntegrationsIcon /> },
  { id: 'instructions', label: 'Instructions', icon: <InstructionsIcon /> },
  { id: 'danger', label: 'Danger zone', icon: <WarningIcon /> },
] as const

/** Full-page workspace settings, a page each: general, folders, agent accounts, integrations,
 * instructions, danger zone. What is changed on any of them is saved together. */
export function WorkspaceSettings({ workspace }: { workspace: string }) {
  const transport = useTransport()
  const { summary, accounts, muted, setMuted } = useClientStore(
    useShallow((s) => ({
      summary: s.workspaces.find((w) => w.name === workspace),
      accounts: s.accounts,
      muted: s.muted,
      setMuted: s.setMuted,
    })),
  )
  const popOverlay = useAppStore((s) => s.popOverlay)
  const workspaceNames = useClientStore((s) => s.workspaces).map((w) => w.name)

  const notificationsOn = !(muted[workspace] ?? false)
  const setNotifications = (on: boolean) => {
    setMuted(workspace, !on)
    transport.send({ type: 'mute-workspace', workspace, muted: !on })
  }

  useEffect(() => {
    transport.send({ type: 'list-accounts' })
  }, [transport])

  const agents = useMemo(
    () => [
      ...new Set([
        ...PROVIDERS.map((p) => p.value),
        ...(summary?.accounts.map((a) => a.agent) ?? []),
      ]),
    ],
    [summary],
  )
  // The accounts the workspace binds to an agent, in order: its tabs run under the first, and a tab
  // can be moved to any of the others. An agent bound to none shows the default account.
  const boundAccounts = (agent: string) => {
    const bound = summary?.accounts.filter((a) => a.agent === agent).map((a) => a.id) ?? []
    return bound.length > 0 ? bound : ['personal']
  }
  const initialFolders = useMemo(() => {
    const root = summary?.root ?? ''
    return (summary?.folders ?? []).map((folder) => (folder === '.' ? root : `${root}/${folder}`))
  }, [summary])

  const [bindings, setBindings] = useState<Record<string, string[]>>(() =>
    Object.fromEntries(agents.map((agent) => [agent, boundAccounts(agent)])),
  )
  const [name, setName] = useState(workspace)
  const [instructions, setInstructions] = useState(summary?.instructions ?? '')
  const [folderPaths, setFolderPaths] = useState<string[]>(initialFolders)
  // The color chosen for it ('' for none); what it shows falls back to one picked from its name.
  const [color, setColor] = useState(summary?.color ?? '')
  const shownColor = workspaceColor(workspace, color)
  const customColor = !WORKSPACE_COLORS.some((preset) => preset.hex === shownColor)

  // Prepare each agent's row (label, its accounts, the ones it could add) once, so the JSX only
  // renders.
  const agentRows = useMemo(
    () =>
      agents.map((agent) => {
        const chosen = bindings[agent] ?? ['personal']
        const names = [
          ...new Set([
            'personal',
            ...accounts.filter((a) => agent in a.providers).map((a) => a.name),
            ...chosen,
          ]),
        ]
        return {
          agent,
          label: PROVIDERS.find((p) => p.value === agent)?.label ?? agent,
          chosen,
          options: names.map((name) => ({ value: name, label: name })),
          // Another account can be added while one that configures the agent is left over.
          spare: accounts
            .filter((a) => agent in a.providers)
            .map((a) => a.name)
            .filter((name) => !chosen.includes(name)),
        }
      }),
    [agents, accounts, bindings],
  )
  const setAccount = (agent: string, index: number, account: string) =>
    setBindings((prev) => {
      const list = [...(prev[agent] ?? ['personal'])]
      list[index] = account
      return { ...prev, [agent]: [...new Set(list)] }
    })
  const addAccount = (agent: string, account: string) =>
    setBindings((prev) => ({ ...prev, [agent]: [...(prev[agent] ?? []), account] }))
  const dropAccount = (agent: string, index: number) =>
    setBindings((prev) => ({
      ...prev,
      [agent]: (prev[agent] ?? []).filter((_, at) => at !== index),
    }))

  const nameChanged = name.trim() !== '' && name.trim() !== workspace
  const accountsChanged = agents.some(
    (agent) => (bindings[agent] ?? ['personal']).join('\n') !== boundAccounts(agent).join('\n'),
  )
  const instructionsChanged = instructions.trim() !== (summary?.instructions ?? '').trim()
  const colorChanged = color !== (summary?.color ?? '')
  const foldersChanged =
    folderPaths.length !== initialFolders.length ||
    folderPaths.some((path) => !initialFolders.includes(path))
  const changed =
    nameChanged || accountsChanged || instructionsChanged || foldersChanged || colorChanged

  const addFolder = async () => {
    const picked = await pickFolder('Add a work folder')
    if (picked) setFolderPaths((prev) => [...new Set([...prev, picked])])
  }
  const dropFolder = (path: string) =>
    setFolderPaths((prev) => (prev.length > 1 ? prev.filter((p) => p !== path) : prev))

  const discard = () => {
    setName(workspace)
    setBindings(Object.fromEntries(agents.map((agent) => [agent, boundAccounts(agent)])))
    setInstructions(summary?.instructions ?? '')
    setFolderPaths(initialFolders)
    setColor(summary?.color ?? '')
  }
  const save = () => {
    if (!summary) return
    const edit = {
      name,
      folders: folderPaths,
      bindings: Object.fromEntries(
        agents.map((agent) => [agent, bindings[agent] ?? boundAccounts(agent)]),
      ),
      instructions,
      color,
    }
    transport.send(updateSpaceMessage(summary, edit, accounts))
  }

  const [removeOpen, setRemoveOpen] = useState(false)
  const exportSpace = () => transport.send({ type: 'export-space', workspace })
  const removeSpace = () => setRemoveOpen(true)

  const [section, setSection] = useState<(typeof NAV)[number]['id']>('general')

  return (
    <OverlayShell
      title={workspace}
      nav={
        <OverlayNav label="Settings">
          {NAV.map((item) => (
            <OverlayNavItem
              key={item.id}
              icon={item.icon}
              label={item.label}
              active={section === item.id}
              danger={item.id === 'danger'}
              onClick={() => setSection(item.id)}
            />
          ))}
        </OverlayNav>
      }
      footer={
        changed && (
          <div className="flex h-[64px] flex-none items-center justify-between gap-4 border-[var(--soromi-border-subtle)] border-t bg-[var(--soromi-bg-app)] px-[26px]">
            <span className="flex items-center gap-[9px] text-[13px] text-[var(--soromi-text-dim)]">
              <span className="h-[7px] w-[7px] rounded-full bg-[var(--soromi-amber)]" />
              Unsaved changes
            </span>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={discard}
                className="cursor-pointer appearance-none rounded-[10px] border border-[var(--soromi-border-strong)] bg-transparent px-[18px] py-[10px] font-semibold text-[13.5px] text-[var(--soromi-text-dim)] transition-colors hover:border-[var(--soromi-text-ghost)]"
              >
                Discard
              </button>
              <button
                type="button"
                onClick={save}
                className="cursor-pointer appearance-none rounded-[10px] border-none bg-[var(--soromi-accent)] px-[22px] py-[10px] font-bold text-[13.5px] text-[var(--soromi-accent-on)] hover:bg-[var(--soromi-accent-hover)]"
              >
                Save changes
              </button>
            </div>
          </div>
        )
      }
    >
      <div className="mx-auto max-w-[894px] px-8 pt-14 pb-24">
        {section === 'general' && (
          <>
            <header className="flex items-center gap-5">
              <span
                className="flex h-[62px] w-[62px] flex-none items-center justify-center rounded-[14px] font-semibold text-[20px]"
                style={{ background: tint(shownColor, 22), color: shownColor }}
              >
                {workspaceInitials(workspace, workspaceNames)}
              </span>
              <div>
                <div className="font-medium text-[24px] text-[var(--soromi-text)] tracking-[-0.01em]">
                  {workspace}
                </div>
                <div className="mt-1 text-[14px] text-[var(--soromi-text-muted)]">
                  {folderPaths.length} {folderPaths.length === 1 ? 'folder' : 'folders'} ·{' '}
                  {agents.length} {agents.length === 1 ? 'agent' : 'agents'}
                </div>
              </div>
            </header>

            <section>
              <div className={SECTION_HEAD}>
                <h2 className={H2}>Name</h2>
              </div>
              <Input
                className="rounded-[10px] bg-[var(--soromi-bg-tab)]"
                value={name}
                placeholder="Workspace name"
                onChange={(event) => setName(event.target.value)}
              />
            </section>
            <section>
              <div className={SECTION_HEAD}>
                <h2 className={H2}>Color</h2>
              </div>
              <div className={CARD}>
                {/* The color as the app wears it: the tile, and a new chat's field of dots. */}
                <div
                  aria-hidden="true"
                  className="relative h-[150px] border-[var(--soromi-border-subtle)] border-b bg-[var(--soromi-bg-terminal)]"
                >
                  <div className="absolute inset-0">
                    <DotField color={shownColor} {...PREVIEW_FIELD} />
                  </div>
                  <span
                    className="absolute top-[18px] left-[18px] flex h-[34px] w-[34px] items-center justify-center rounded-[10px] font-semibold text-[13px]"
                    style={{ background: tint(shownColor, 26), color: shownColor }}
                  >
                    {workspaceInitials(workspace, workspaceNames)}
                  </span>
                  <div className="-translate-x-1/2 absolute bottom-4 left-1/2 box-border flex h-[34px] w-[min(420px,70%)] items-center justify-between rounded-[9px] border border-[var(--soromi-border)] bg-[var(--soromi-bg-terminal)] pr-1.5 pl-3">
                    <span className="text-[12px] text-[var(--soromi-text-faint)]">
                      Message the agent…
                    </span>
                    <span className="h-[22px] w-[22px] rounded-[6px] bg-[var(--soromi-accent)]" />
                  </div>
                </div>
                <div className="flex items-center gap-6 px-[22px] py-4">
                  <div className="flex min-w-0 flex-1 flex-col gap-[3px] leading-[1.5]">
                    <span className="text-[14px] text-[var(--soromi-text)]">Workspace color</span>
                    <span className="text-[13px] text-[var(--soromi-text-muted)]">
                      Shows on its tile in the rail and on its sessions in Needs you.
                    </span>
                  </div>
                  <div className="flex flex-none items-center gap-2.5">
                    {WORKSPACE_COLORS.map(({ hex, label }) => {
                      const on = shownColor === hex
                      return (
                        <button
                          type="button"
                          aria-pressed={on}
                          key={hex}
                          title={label}
                          aria-label={label}
                          onClick={() => setColor(hex)}
                          className="flex h-[26px] w-[26px] cursor-pointer appearance-none items-center justify-center rounded-[8px] border-none p-0 transition-transform hover:scale-[1.08]"
                          style={{ background: hex, boxShadow: on ? colorRing(hex) : undefined }}
                        >
                          {on && <CheckGlyph />}
                        </button>
                      )
                    })}
                    {/* Any other color, behind the system's picker: the swatch shows it once chosen. */}
                    <span
                      title="Custom color"
                      className="relative flex h-[26px] w-[26px] flex-none items-center justify-center rounded-[8px]"
                      style={{
                        background: customColor
                          ? shownColor
                          : 'conic-gradient(#e08585,#e0b341,#3ecf8e,#4fd1d9,#6b93d6,#a78bfa,#e08585)',
                        boxShadow: customColor ? colorRing(shownColor) : undefined,
                      }}
                    >
                      {customColor ? <CheckGlyph /> : <PlusGlyph />}
                      <label htmlFor="ws-custom-color" className="sr-only">
                        Custom color
                      </label>
                      <input
                        id="ws-custom-color"
                        type="color"
                        value={shownColor}
                        onChange={(event) => setColor(event.target.value)}
                        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                      />
                    </span>
                  </div>
                </div>
              </div>
            </section>
            <section>
              <div className={SECTION_HEAD}>
                <h2 className={H2}>Notifications</h2>
              </div>
              <div className={CARD}>
                <div className="flex items-center justify-between gap-6 px-[22px] py-4">
                  <div className="flex min-w-0 flex-col gap-[3px] leading-[1.5]">
                    <span className="text-[14px] text-[var(--soromi-text)]">
                      Desktop notifications
                    </span>
                    <span className="text-[13px] text-[var(--soromi-text-muted)]">
                      Play a sound and show a banner when this workspace needs you (while the app is
                      in the background).
                    </span>
                  </div>
                  <Switch checked={notificationsOn} onCheckedChange={setNotifications} />
                </div>
              </div>
            </section>
          </>
        )}
        {section === 'folders' && (
          <section>
            <h2 className={PAGE_TITLE}>Folders</h2>
            <div className={CARD}>
              {folderPaths.map((path) => (
                <div key={path} className={FOLDER_ROW}>
                  <div className="flex min-w-0 flex-col gap-[3px]">
                    <span className={MONO}>{basename(path)}</span>
                    <span className={FOLDER_PATH} title={path}>
                      {path}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="flex-none cursor-pointer appearance-none rounded-lg border-none bg-transparent px-2.5 py-[5px] font-medium text-[var(--soromi-danger-soft)] text-[12.5px] transition-colors enabled:hover:bg-[var(--soromi-bg-hover)] disabled:cursor-default disabled:opacity-35"
                    disabled={folderPaths.length <= 1}
                    onClick={() => dropFolder(path)}
                  >
                    Remove
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="flex w-full cursor-pointer appearance-none items-center gap-[9px] border-none bg-transparent px-4 py-[13px] font-semibold text-[13.5px] text-[var(--soromi-accent)] hover:bg-[var(--soromi-bg-hover)]"
                onClick={addFolder}
              >
                <FolderIcon /> Add folder…
              </button>
            </div>
            <p className={HELP}>
              Adding or removing folders relaunches this workspace's tabs so agents pick up the new
              paths.
            </p>
          </section>
        )}
        {section === 'agents' && (
          <section>
            <h2 className={PAGE_TITLE}>Agent accounts</h2>
            <div className="flex flex-col gap-3">
              {agentRows.map((row) => (
                <div
                  key={row.agent}
                  className="flex items-start gap-4 rounded-[13px] border border-[var(--soromi-border)] bg-[var(--soromi-bg-sidebar)] px-4 py-3"
                >
                  <span className="flex h-9 w-[130px] flex-none items-center gap-[11px] text-[var(--soromi-text)] text-sm">
                    <ProviderIcon provider={row.agent} size={16} />
                    {row.label}
                  </span>
                  <div className="flex flex-col gap-2">
                    {row.chosen.map((account, index) => (
                      <div key={account} className="flex items-center gap-2">
                        <Select
                          value={account}
                          onValueChange={(value) => value && setAccount(row.agent, index, value)}
                        >
                          <SelectTrigger className="w-[200px] flex-none rounded-[9px] bg-[var(--soromi-bg-field)]">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {row.options
                              .filter(
                                (option) =>
                                  option.value === account || !row.chosen.includes(option.value),
                              )
                              .map((option) => (
                                <SelectItem key={option.value} value={option.value}>
                                  {option.label}
                                </SelectItem>
                              ))}
                          </SelectContent>
                        </Select>
                        {index === 0 ? (
                          row.chosen.length > 1 && (
                            <span className="text-[11px] text-[var(--soromi-text-faint)]">
                              Default
                            </span>
                          )
                        ) : (
                          <button
                            type="button"
                            title="Remove this account"
                            onClick={() => dropAccount(row.agent, index)}
                            className="flex h-[26px] w-[26px] cursor-pointer appearance-none items-center justify-center rounded-[7px] border-none bg-transparent text-[var(--soromi-text-faint)] hover:bg-[var(--soromi-bg-hover)] hover:text-[var(--soromi-text-dim)]"
                          >
                            <svg
                              width="13"
                              height="13"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.9"
                              strokeLinecap="round"
                              aria-hidden="true"
                            >
                              <path d="M6 6l12 12M18 6L6 18" />
                            </svg>
                          </button>
                        )}
                      </div>
                    ))}
                    {row.spare.length > 0 && (
                      <button
                        type="button"
                        onClick={() => addAccount(row.agent, row.spare[0])}
                        className="flex w-fit cursor-pointer appearance-none items-center gap-1.5 rounded-md border-none bg-transparent px-1 py-0.5 text-[12px] text-[var(--soromi-text-faint)] hover:text-[var(--soromi-text-dim)]"
                      >
                        + Add another account
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <p className={HELP}>
              New tabs run under an agent's default account. With more than one, each session can be
              moved to another from its composer, or started under one from New session. Changing
              the default relaunches the tabs that follow it.
            </p>
          </section>
        )}
        {section === 'integrations' && (
          <section>
            <h2 className={PAGE_TITLE}>Integrations</h2>
            <p className={PAGE_HINT}>
              What this workspace's agents can use. Integrations belong to an account, so you set
              them up once there and every workspace using that account gets them.
            </p>
            {summary && <WorkspaceIntegrations workspace={summary} bindings={bindings} />}
          </section>
        )}
        {section === 'instructions' && (
          <section>
            <h2 className={PAGE_TITLE}>Instructions</h2>
            <p className={PAGE_HINT}>
              Appended to the agent's system prompt. Applies to new tabs (Claude only, for now).
            </p>
            <Textarea
              className="min-h-[120px]"
              rows={6}
              placeholder="e.g. This is a monorepo. Prefer pnpm. Never edit generated files."
              value={instructions}
              onChange={(event) => setInstructions(event.target.value)}
            />
          </section>
        )}
        {section === 'danger' && (
          <section>
            <h2 className={PAGE_TITLE}>Danger zone</h2>
            <div className="overflow-hidden rounded-[14px] border border-[color-mix(in_srgb,var(--soromi-danger-soft)_28%,transparent)] bg-[color-mix(in_srgb,var(--soromi-danger-soft)_5%,transparent)]">
              <div className="flex items-center justify-between gap-4 border-[color-mix(in_srgb,var(--soromi-danger-soft)_18%,transparent)] border-b px-[18px] py-4">
                <div className="min-w-0">
                  <div className="text-[13.5px] text-[var(--soromi-text-dim)]">
                    Export workspace
                  </div>
                  <div className="mt-0.5 text-[12.5px] text-[var(--soromi-text-faint)]">
                    Write <span className={MONO}>soromi.space.json</span> to the workspace root.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={exportSpace}
                  className="flex-none cursor-pointer appearance-none rounded-[9px] border border-[color-mix(in_srgb,var(--soromi-danger-soft)_40%,transparent)] bg-transparent px-[15px] py-[9px] font-semibold text-[13px] text-[var(--soromi-danger-soft)] transition-colors hover:bg-[color-mix(in_srgb,var(--soromi-danger-soft)_12%,transparent)]"
                >
                  Export
                </button>
              </div>
              <div className="flex items-center justify-between gap-4 px-[18px] py-4">
                <div className="min-w-0">
                  <div className="text-[13.5px] text-[var(--soromi-text-dim)]">
                    Delete workspace
                  </div>
                  <div className="mt-0.5 text-[12.5px] text-[var(--soromi-text-faint)]">
                    Removes it and stops its agents. This can't be undone.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={removeSpace}
                  className="flex-none cursor-pointer appearance-none rounded-[9px] border-none bg-[var(--soromi-danger-soft)] px-[15px] py-[9px] font-bold text-[13px] text-[var(--soromi-danger-on)] hover:bg-[var(--soromi-danger-hover)]"
                >
                  Delete…
                </button>
              </div>
            </div>
          </section>
        )}
      </div>

      <ConfirmDialog
        open={removeOpen}
        onOpenChange={setRemoveOpen}
        title="Remove workspace"
        destructive
        confirmLabel="Remove"
        onConfirm={() => {
          transport.send({ type: 'remove-space', workspace })
          popOverlay()
          setRemoveOpen(false)
        }}
      >
        Remove "{workspace}"? This stops its agents.
      </ConfirmDialog>
    </OverlayShell>
  )
}

/** The ring around the chosen color swatch: a gap, then the color itself. */
function colorRing(hex: string): string {
  return `0 0 0 2px var(--soromi-bg-terminal), 0 0 0 4px ${hex}`
}

/** The tick on the chosen swatch, in ink dark enough for any of the colors. */
function CheckGlyph() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 20 20"
      fill="none"
      stroke="rgba(0,0,0,0.72)"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 10l4 4 8-9" />
    </svg>
  )
}

/** The `+` on the custom swatch while no custom color is chosen. */
function PlusGlyph() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="rgba(0,0,0,0.72)"
      strokeWidth="2.6"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}
