//Packages
import {
  INTEGRATION_AGENTS,
  agentLabel,
  boundAccounts,
  integrationDetail,
  integrationKey,
  integrationStatusLabel,
  integrationsKey,
  isIntegrationAgent,
  joinNames,
  settingsAgents,
  useClientStore,
  workspaceFolderPaths,
  workspacesUsing,
} from '@soromi/client'
import { ProviderIcon } from '@soromi/ui'

//Store
import { useAppStore } from '@/stores/app-store'

//Components
import { IntegrationTile } from '@/features/settings/integration-tile'
import { Badge, Chevron, TEXT_ACTION } from '@/features/settings/layout'
import { OtherIntegrations } from '@/features/settings/other-integrations'
import { useIntegrationLists } from '@/features/settings/use-integrations'

//Types
import type { Integration, WorkspaceSummary } from '@soromi/protocol'

/**
 * What a workspace's agents can use: a card per agent, with the integrations of each account it
 * runs under here. They are the account's, so changing them is done on their own page.
 */
export function WorkspaceIntegrations({
  workspace,
  bindings,
}: {
  workspace: WorkspaceSummary
  /** The accounts each agent runs under, as the settings have them now. */
  bindings: Record<string, string[]>
}) {
  const { lists } = useIntegrationLists()
  const bound = new Set(workspace.accounts.map((account) => account.agent))
  const agents = settingsAgents(workspace).filter(
    (agent) => (INTEGRATION_AGENTS as readonly string[]).includes(agent) || bound.has(agent),
  )
  const home = workspaceFolderPaths(workspace)
  return (
    <div className="flex flex-col gap-3.5">
      {agents.map((agent) => {
        const accounts = bindings[agent] ?? boundAccounts(workspace, agent)
        return (
          <div
            key={agent}
            className="divide-y divide-[var(--soromi-border-subtle)] overflow-hidden rounded-[12px] border border-[var(--soromi-border)]"
          >
            <div className="flex items-center gap-3 px-[18px] py-2.5 text-[var(--soromi-text)]">
              <ProviderIcon provider={agent} size={16} />
              <span className="text-[14.5px] text-[var(--soromi-text)]">{agentLabel(agent)}</span>
              {accounts.length === 1 ? (
                <span
                  title="Account this agent runs under in this workspace"
                  className="flex items-center gap-1.5 rounded-[7px] bg-[var(--soromi-bg-hover)] px-2.5 py-[3px] text-[13px] text-[var(--soromi-text-dim)]"
                >
                  <PersonIcon />
                  {accounts[0]}
                </span>
              ) : (
                <span className="text-[13px] text-[var(--soromi-text-muted)]">
                  {accounts.length} accounts
                </span>
              )}
            </div>
            {isIntegrationAgent(agent) ? (
              accounts.map((account, at) => (
                <AccountGroup
                  key={account}
                  workspace={workspace.name}
                  agent={agent}
                  account={account}
                  items={lists[integrationsKey(agent, account)]?.items}
                  folders={home}
                  head={accounts.length > 1}
                  first={at === 0}
                />
              ))
            ) : (
              <p className="m-0 px-[18px] py-4 text-[13px] text-[var(--soromi-text-muted)]">
                Soromi doesn't manage integrations for {agentLabel(agent)} yet.
              </p>
            )}
          </div>
        )
      })}
    </div>
  )
}

/** One account's integrations in an agent's card, and who else has them. */
function AccountGroup({
  workspace,
  agent,
  account,
  items,
  folders,
  head,
  first,
}: {
  workspace: string
  agent: string
  account: string
  items: Integration[] | undefined
  folders: string[]
  head: boolean
  first: boolean
}) {
  const openSettingsAt = useAppStore((s) => s.openSettingsAt)
  const workspaces = useClientStore((s) => s.workspaces)
  const others = workspacesUsing(workspaces, account, agent).filter((name) => name !== workspace)
  const own = items?.filter((item) => item.scope === 'account') ?? []
  // A project's is this workspace's when it is for one of its folders, or for one above them.
  const rest =
    items?.filter(
      (item) =>
        item.scope !== 'account' &&
        (item.scope !== 'project' || folders.some((folder) => isFor(item, folder))),
    ) ?? []
  return (
    <div className="flex flex-col py-2">
      {head && (
        <div className="flex items-center gap-2 px-[18px] py-1.5 text-[13.5px] text-[var(--soromi-text)]">
          <PersonIcon />
          <span className="font-semibold">{account}</span>
          {first && <Badge label="default" tone="off" />}
        </div>
      )}
      {own.map((item) => {
        const badge = integrationStatusLabel(item)
        return (
          <button
            key={item.id}
            type="button"
            onClick={() =>
              openSettingsAt({ section: 'integrations', integration: integrationKey(item) })
            }
            className="flex w-full cursor-pointer appearance-none items-center gap-3 border-none bg-transparent px-[18px] py-[9px] text-left hover:bg-[var(--soromi-bg-hover)]"
          >
            <IntegrationTile item={item} size={26} />
            <span className="truncate text-[14px] text-[var(--soromi-text)]">{item.name}</span>
            {badge && <Badge {...badge} />}
            <span className="min-w-0 flex-1 truncate text-right text-[13px] text-[var(--soromi-text-muted)]">
              {integrationDetail(item)}
            </span>
          </button>
        )
      })}
      {own.length === 0 && (
        <div className="px-[18px] py-[9px] text-[13px] text-[var(--soromi-text-muted)]">
          {items ? 'None yet.' : `Asking ${agentLabel(agent)}…`}
        </div>
      )}
      <div className="flex items-center justify-between gap-4 px-[18px] py-2">
        <span className="text-[13px] text-[var(--soromi-text-muted)]" title={others.join(', ')}>
          {others.length > 0
            ? `Shared with ${joinNames(others)}, which ${others.length === 1 ? 'uses' : 'use'} the same account.`
            : 'Only this workspace uses this account.'}
        </span>
        <button
          type="button"
          className={`${TEXT_ACTION} flex flex-none items-center gap-1.5`}
          onClick={() => openSettingsAt({ section: 'integrations' })}
        >
          Add more
          <Chevron />
        </button>
      </div>
      {rest.length > 0 && (
        <div className="flex flex-col gap-2 px-[18px] pt-1 pb-2">
          <OtherIntegrations items={rest} />
        </div>
      )}
    </div>
  )
}

/** Whether a project's integration is for a folder: the project is it, or above it. Told as `~/…`. */
function isFor(item: Integration, folder: string): boolean {
  const project = item.project ?? ''
  const below = folder.replace(/^\/(Users|home)\/[^/]+(?=\/|$)/, '~')
  return [folder, below].some((path) => path === project || path.startsWith(`${project}/`))
}

function PersonIcon() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="flex-none text-[var(--soromi-text-muted)]"
    >
      <circle cx="12" cy="8" r="4" />
      <path d="M5 21a7 7 0 0 1 14 0" />
    </svg>
  )
}
