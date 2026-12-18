import { boundAccounts, isIntegrationAgent } from '@soromi/core'
import { useMemo } from 'react'

//Components
import { AgentIntegrations } from './agent'

//Helpers
import { getIntegrationAgents } from '../helpers'

//Hooks
import { useIntegrations } from '@/hooks/use-integrations'

//Type
import type { WorkspaceIntegrationsProps } from '../types'

/**
 * What a workspace's agents can use, agent by agent and account by account. They are the
 * account's, set up on the computer: here they are only to look at.
 */
export const WorkspaceIntegrations = (props: WorkspaceIntegrationsProps) => {
  const workspace = props.workspace

  const rows = useMemo(
    () =>
      getIntegrationAgents(workspace).map((agent) => ({
        agent,
        accounts: boundAccounts(workspace, agent),
      })),
    [workspace],
  )
  const logins = useMemo(
    () =>
      rows
        .filter((row) => isIntegrationAgent(row.agent))
        .flatMap((row) => row.accounts.map((account) => ({ agent: row.agent, account }))),
    [rows],
  )
  useIntegrations(logins)

  return rows.map((row) => (
    <AgentIntegrations
      key={row.agent}
      workspace={workspace}
      agent={row.agent}
      accounts={row.accounts}
    />
  ))
}
