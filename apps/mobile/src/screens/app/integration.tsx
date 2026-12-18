import { integrationLogins, integrationPreset, workspacesUsing } from '@soromi/core'
import { Stack, useLocalSearchParams } from 'expo-router'
import { useMemo } from 'react'
import { ScrollView, View } from 'react-native'

//Components
import { Badge, Card, IntegrationTile, Text } from '@/components'

//Config
import { layout } from '@/config/layout'
import { defineStyles, useThemedStyles } from '@/config/theme'

//Features
import { ConnectionRow } from '@/features/integrations/components/connection-row'
import { LinkBanner } from '@/features/layout/components/link-banner'

//Constants
import { INTEGRATIONS } from '@/features/integrations/constants/integrations'

//Helpers
import { findEntry, getTools } from '@/features/integrations/helpers'
import { getHeaderTitle } from '@/features/layout/helpers'

//Hooks
import { useAccounts } from '@/hooks/use-accounts'
import { useIntegrations } from '@/hooks/use-integrations'

//State
import { useDaemonWorkspaces } from '@/states/daemon/daemon.state.hook'

/** One integration: what it is, the accounts it is connected in, and the tools it offers. */
export const IntegrationScreen = () => {
  const styles = useThemedStyles(makeStyles)
  const params = useLocalSearchParams<{ key: string }>()
  const key = params.key
  const profiles = useAccounts()
  const workspaces = useDaemonWorkspaces()

  const logins = useMemo(() => integrationLogins(profiles), [profiles])
  const lists = useIntegrations(logins)
  const entry = useMemo(() => findEntry(profiles, lists, key), [profiles, lists, key])
  const preset = entry?.preset ?? integrationPreset(key)
  const tools = useMemo(() => (entry ? getTools(entry) : []), [entry])

  const options = useMemo(() => getHeaderTitle(entry?.name ?? ''), [entry?.name])

  return (
    <View style={styles.root}>
      <Stack.Screen options={options} />
      <LinkBanner />
      <ScrollView contentContainerStyle={styles.content}>
        {entry ? (
          <>
            <View style={styles.top}>
              <IntegrationTile item={entry.sample} size={52} />
              <View style={styles.text}>
                <Text variant="heading2">{entry.name}</Text>
                <Text variant="bodySm" tone="muted">
                  {preset?.blurb ?? INTEGRATIONS.custom}
                </Text>
              </View>
            </View>
            <View style={styles.badges}>
              <Badge
                label={
                  entry.sample.transport === 'stdio' ? INTEGRATIONS.local : INTEGRATIONS.remote
                }
              />
              {tools.length > 0 && <Badge label={INTEGRATIONS.tools(tools.length)} />}
            </View>
            <Text variant="label" tone="muted" style={styles.label}>
              {INTEGRATIONS.connections}
            </Text>
            <Card>
              {entry.connections.map((connection) => (
                <ConnectionRow
                  key={`${connection.agent}/${connection.account}/${connection.item.id}`}
                  connection={connection}
                  used={workspacesUsing(workspaces, connection.account, connection.agent)}
                />
              ))}
            </Card>
            {tools.length > 0 && (
              <>
                <Text variant="label" tone="muted" style={styles.label}>
                  {INTEGRATIONS.toolList}
                </Text>
                <View style={styles.badges}>
                  {tools.map((tool) => (
                    <Badge key={tool} label={tool} />
                  ))}
                </View>
              </>
            )}
            <Text variant="caption" tone="muted">
              {INTEGRATIONS.readOnly}
            </Text>
          </>
        ) : (
          <Text variant="bodySm" tone="muted" style={styles.message}>
            {Object.keys(lists).length > 0 ? INTEGRATIONS.missing : INTEGRATIONS.loading}
          </Text>
        )}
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
  top: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md },
  text: { flex: 1 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs },
  label: { paddingTop: theme.spacing.sm2 },
  message: { padding: theme.spacing.lg, textAlign: 'center' },
}))
