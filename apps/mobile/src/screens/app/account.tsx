import {
  INTEGRATION_AGENTS,
  accountViews,
  agentLabel,
  integrationsKey,
  joinNames,
  workspaceColor,
  workspacesUsing,
} from '@soromi/core'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useCallback, useMemo } from 'react'
import { ScrollView, View } from 'react-native'

//Components
import { Card, Text, WorkspaceTile } from '@/components'

//Config
import { layout } from '@/config/layout'
import { defineStyles, useThemedStyles } from '@/config/theme'

//Features
import { ItemRow } from '@/features/integrations/components/item-row'
import { OtherIntegrations } from '@/features/integrations/components/others'
import { LinkBanner } from '@/features/layout/components/link-banner'
import { LoginRow } from '@/features/workspaces/components/login-row'

//Constants
import { INTEGRATIONS } from '@/features/integrations/constants/integrations'
import { WORKSPACES } from '@/features/workspaces/constants/workspaces'

//Helpers
import { getIntegrationHref, splitItems } from '@/features/integrations/helpers'
import { getHeaderTitle } from '@/features/layout/helpers'

//Hooks
import { useAccounts } from '@/hooks/use-accounts'
import { useIntegrations } from '@/hooks/use-integrations'
import { useLogins } from '@/hooks/use-logins'

//State
import { useDaemonWorkspaces } from '@/states/daemon/daemon.state.hook'

/**
 * One account: the workspaces that use it, its logins, and the integrations its agents have. The
 * default account is the computer user's own logins.
 */
export const AccountScreen = () => {
  const styles = useThemedStyles(makeStyles)
  const router = useRouter()
  const params = useLocalSearchParams<{ name: string }>()
  const name = params.name
  const profiles = useAccounts()
  const status = useLogins(profiles)
  const workspaces = useDaemonWorkspaces()

  const account = useMemo(
    () => accountViews(profiles, status).find((one) => one.name === name),
    [profiles, status, name],
  )
  const used = useMemo(() => workspacesUsing(workspaces, name), [workspaces, name])
  const names = useMemo(() => workspaces.map((workspace) => workspace.name), [workspaces])
  const agents = useMemo(
    () =>
      INTEGRATION_AGENTS.filter((agent) => account?.logins.some((login) => login.agent === agent)),
    [account],
  )
  const logins = useMemo(() => agents.map((agent) => ({ agent, account: name })), [agents, name])
  const lists = useIntegrations(logins)
  const listed = useMemo(
    () =>
      agents.map((agent) => ({
        agent,
        ...splitItems(lists[integrationsKey(agent, name)]?.items ?? []),
      })),
    [agents, lists, name],
  )
  const own = listed.flatMap((list) => list.own.map((item) => ({ agent: list.agent, item })))
  const others = useMemo(() => listed.flatMap((list) => list.others), [listed])
  const answered = agents.some((agent) => lists[integrationsKey(agent, name)])

  const handleOpen = useCallback((key: string) => router.push(getIntegrationHref(key)), [router])
  const options = useMemo(() => getHeaderTitle(name), [name])
  const copy = WORKSPACES.accounts

  return (
    <View style={styles.root}>
      <Stack.Screen options={options} />
      <LinkBanner />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.used}>
          {used.map((workspace) => (
            <WorkspaceTile
              key={workspace}
              name={workspace}
              color={workspaceColor(
                workspace,
                workspaces.find((one) => one.name === workspace)?.color,
              )}
              names={names}
              size={24}
            />
          ))}
          <Text variant="bodySm" tone="muted" style={styles.text}>
            {`${account?.own ? `${copy.own} ` : ''}${
              used.length === 0 ? INTEGRATIONS.unused : INTEGRATIONS.usedBy(joinNames(used))
            }`}
          </Text>
        </View>

        <Text variant="label" tone="muted" style={styles.label}>
          {copy.logins}
        </Text>
        <Card>
          {account && account.logins.length > 0 ? (
            account.logins.map((login) => (
              <LoginRow key={login.agent} account={name} login={login} />
            ))
          ) : (
            <Text variant="bodySm" tone="muted" style={styles.none}>
              {copy.noLogins}
            </Text>
          )}
        </Card>

        <Text variant="label" tone="muted" style={styles.label}>
          {INTEGRATIONS.title}
        </Text>
        <Card>
          {own.length > 0 ? (
            own.map(({ agent, item }) => (
              <ItemRow
                key={`${agent}/${item.id}`}
                item={item}
                lead={agents.length > 1 ? agentLabel(agent) : undefined}
                onOpen={handleOpen}
              />
            ))
          ) : (
            <Text variant="bodySm" tone="muted" style={styles.none}>
              {answered || agents.length === 0 ? INTEGRATIONS.none : INTEGRATIONS.loading}
            </Text>
          )}
        </Card>
        <OtherIntegrations items={others} />
        <Text variant="caption" tone="muted">
          {copy.readOnly}
        </Text>
      </ScrollView>
    </View>
  )
}

const makeStyles = defineStyles((theme) => ({
  root: { flex: 1, backgroundColor: theme.surface.page },
  // Read in a column: on a wide screen it stops growing and sits in the middle.
  content: {
    width: '100%',
    maxWidth: layout.sheet,
    alignSelf: 'center',
    gap: theme.spacing.sm2,
    padding: theme.spacing.lg,
  },
  used: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: theme.spacing.xs },
  text: { flexShrink: 1 },
  label: { paddingTop: theme.spacing.sm2 },
  none: { padding: theme.spacing.md },
}))
