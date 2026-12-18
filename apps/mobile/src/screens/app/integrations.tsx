import { integrationDirectory, integrationLogins } from '@soromi/core'
import { Stack, useRouter } from 'expo-router'
import { useCallback, useMemo } from 'react'
import { ScrollView, View } from 'react-native'

//Components
import { Card, Text } from '@/components'

//Config
import { layout } from '@/config/layout'
import { defineStyles, useThemedStyles } from '@/config/theme'

//Features
import { EntryRow } from '@/features/integrations/components/entry-row'
import { LinkBanner } from '@/features/layout/components/link-banner'

//Constants
import { INTEGRATIONS } from '@/features/integrations/constants/integrations'

//Helpers
import { getEntryKey, getIntegrationHref } from '@/features/integrations/helpers'
import { getHeaderTitle } from '@/features/layout/helpers'

//Hooks
import { useAccounts } from '@/hooks/use-accounts'
import { useIntegrations } from '@/hooks/use-integrations'

//State
import { useLinkOnline } from '@/states/link/link.state.hook'

/**
 * Every integration on the computer, each once with the accounts it is connected in. Only to look
 * at: they are connected and changed on the computer.
 */
export const IntegrationsScreen = () => {
  const styles = useThemedStyles(makeStyles)
  const router = useRouter()
  const online = useLinkOnline()
  const profiles = useAccounts()

  const logins = useMemo(() => integrationLogins(profiles), [profiles])
  const lists = useIntegrations(logins)
  const entries = useMemo(() => integrationDirectory(profiles, lists), [profiles, lists])
  const listed = Object.keys(lists).length > 0

  const handleOpen = useCallback((key: string) => router.push(getIntegrationHref(key)), [router])
  const options = useMemo(() => getHeaderTitle(INTEGRATIONS.title), [])

  return (
    <View style={styles.root}>
      <Stack.Screen options={options} />
      <LinkBanner />
      <ScrollView contentContainerStyle={styles.content}>
        <Text variant="bodySm" tone="muted">
          {INTEGRATIONS.intro}
        </Text>
        {entries.length > 0 ? (
          <Card>
            {entries.map((entry) => (
              <EntryRow key={getEntryKey(entry)} entry={entry} onOpen={handleOpen} />
            ))}
          </Card>
        ) : (
          <Text variant="bodySm" tone="muted" style={styles.message}>
            {listed ? INTEGRATIONS.empty : online ? INTEGRATIONS.loading : INTEGRATIONS.offline}
          </Text>
        )}
        <Text variant="caption" tone="muted">
          {INTEGRATIONS.readOnly}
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
    gap: theme.spacing.md,
    padding: theme.spacing.lg,
  },
  message: { padding: theme.spacing.lg, textAlign: 'center' },
}))
