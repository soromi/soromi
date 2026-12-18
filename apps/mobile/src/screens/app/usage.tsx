import { workspaceLogins } from '@soromi/core'
import { Stack, useLocalSearchParams } from 'expo-router'
import { useMemo } from 'react'
import { ScrollView, View } from 'react-native'

//Config
import { layout } from '@/config/layout'
import { defineStyles, useThemedStyles } from '@/config/theme'

//Features
import { LinkBanner } from '@/features/layout/components/link-banner'
import { UsageList } from '@/features/usage/components/list'

//Constants
import { USAGE } from '@/features/usage/constants/usage'

//Helpers
import { getHeaderTitle } from '@/features/layout/helpers'

//Hooks
import { useClock } from '@/hooks/use-clock'

//State
import { useDaemonWorkspace } from '@/states/daemon/daemon.state.hook'

/**
 * How much of their plans a workspace's accounts have used, or every account's: each login's
 * windows as bars, and when each rolls over. The computer reads it from each account and keeps
 * the reading a quarter of an hour.
 */
export const UsageScreen = () => {
  const styles = useThemedStyles(makeStyles)
  const params = useLocalSearchParams<{ name: string }>()
  const workspace = useDaemonWorkspace(params.name)
  const now = useClock()

  const logins = useMemo(() => workspaceLogins(workspace), [workspace])
  const options = useMemo(() => getHeaderTitle(USAGE.title), [])

  return (
    <View style={styles.root}>
      <Stack.Screen options={options} />
      <LinkBanner />
      <ScrollView contentContainerStyle={styles.content}>
        <UsageList logins={logins} now={now} />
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
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.sm,
    paddingBottom: theme.spacing.xl,
  },
}))
