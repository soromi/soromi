import {
  agentLabel,
  groupIntegrations,
  integrationsKey,
  joinNames,
  workspacesUsing,
} from '@soromi/core'
import { useRouter } from 'expo-router'
import { useCallback, useMemo } from 'react'
import { View } from 'react-native'

//Components
import { Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Components
import { ItemRow } from './item-row'
import { OtherGroup } from './other-group'

//Constants
import { INTEGRATIONS } from '../constants/integrations'

//Helpers
import { getIntegrationHref, getWorkspaceItems, splitItems } from '../helpers'

//State
import { useAccountsIntegrations } from '@/states/accounts/accounts.state.hook'
import { useDaemonWorkspaces } from '@/states/daemon/daemon.state.hook'

//Type
import type { AccountIntegrationsProps } from '../types'

/** One account's integrations in a workspace's agent's card, and who else has them. */
export const AccountIntegrations = (props: AccountIntegrationsProps) => {
  const styles = useThemedStyles(makeStyles)
  const router = useRouter()
  const workspaces = useDaemonWorkspaces()
  const workspace = props.workspace
  const agent = props.agent
  const account = props.account
  const list = useAccountsIntegrations()[integrationsKey(agent, account)]

  const { own, others } = useMemo(
    () => splitItems(getWorkspaceItems(workspace, list?.items ?? [])),
    [workspace, list],
  )
  const groups = useMemo(() => groupIntegrations(others), [others])
  const sharing = workspacesUsing(workspaces, account, agent).filter(
    (name) => name !== workspace.name,
  )

  const handleOpen = useCallback((key: string) => router.push(getIntegrationHref(key)), [router])

  return (
    <View style={styles.root}>
      {props.head && (
        <Text variant="bodySemiBold" style={styles.inset}>
          {account}
        </Text>
      )}
      {own.map((item) => (
        <ItemRow key={item.id} item={item} onOpen={handleOpen} />
      ))}
      {own.length === 0 && (
        <Text variant="bodySm" tone="muted" style={styles.inset}>
          {list ? (list.error ?? INTEGRATIONS.none) : INTEGRATIONS.asking(agentLabel(agent))}
        </Text>
      )}
      <Text variant="caption" tone="muted" style={styles.inset}>
        {sharing.length > 0
          ? INTEGRATIONS.shared(joinNames(sharing), sharing.length === 1)
          : INTEGRATIONS.alone}
      </Text>
      {groups.map((group) => (
        <OtherGroup key={group.scope} scope={group.scope} label={group.label} items={group.items} />
      ))}
    </View>
  )
}

const makeStyles = defineStyles((theme) => ({
  root: { paddingVertical: theme.spacing.xs },
  inset: { paddingHorizontal: theme.spacing.md, paddingVertical: theme.spacing.xs },
}))
