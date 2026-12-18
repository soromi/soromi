import {
  accountIntegrationsLine,
  accountViews,
  integrationLogins,
  isIntegrationAgent,
} from '@soromi/core'
import { Stack, useRouter } from 'expo-router'
import { useCallback, useMemo } from 'react'
import { ScrollView, View } from 'react-native'

//Components
import { Card, Text } from '@/components'

//Config
import { layout } from '@/config/layout'
import { defineStyles, useThemedStyles } from '@/config/theme'

//Features
import { LinkBanner } from '@/features/layout/components/link-banner'
import { AccountEntry } from '@/features/workspaces/components/account-entry'

//Constants
import { WORKSPACES } from '@/features/workspaces/constants/workspaces'

//Helpers
import { getHeaderTitle } from '@/features/layout/helpers'
import { getAccountHref } from '@/features/workspaces/helpers'

//Hooks
import { useAccounts } from '@/hooks/use-accounts'
import { useIntegrations } from '@/hooks/use-integrations'
import { useLogins } from '@/hooks/use-logins'

/**
 * The accounts on the computer, its user's own first: the agents each signs in, and what of it
 * wants the person. They are changed on the computer; from here they are looked at and signed in.
 */
export const AccountsScreen = () => {
  const styles = useThemedStyles(makeStyles)
  const router = useRouter()
  const profiles = useAccounts()
  const status = useLogins(profiles)

  const logins = useMemo(() => integrationLogins(profiles), [profiles])
  const lists = useIntegrations(logins)
  const rows = useMemo(
    () =>
      accountViews(profiles, status).map((account) => {
        const agents = account.logins.map((login) => login.agent).filter(isIntegrationAgent)

        return { account, integrations: accountIntegrationsLine(account.name, agents, lists) }
      }),
    [profiles, status, lists],
  )

  const handleOpen = useCallback((name: string) => router.push(getAccountHref(name)), [router])
  const options = useMemo(() => getHeaderTitle(WORKSPACES.accounts.title), [])

  return (
    <View style={styles.root}>
      <Stack.Screen options={options} />
      <LinkBanner />
      <ScrollView contentContainerStyle={styles.content}>
        <Text variant="bodySm" tone="muted">
          {WORKSPACES.accounts.about}
        </Text>
        <Card>
          {rows.map((row) => (
            <AccountEntry
              key={row.account.name}
              account={row.account}
              integrations={row.integrations}
              onOpen={handleOpen}
            />
          ))}
        </Card>
        <Text variant="caption" tone="muted">
          {WORKSPACES.accounts.readOnly}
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
}))
