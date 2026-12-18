import { workspaceLogins } from '@soromi/core'
import { useRouter } from 'expo-router'
import { useCallback, useMemo } from 'react'
import { View } from 'react-native'

//Components
import { ActionRow, PeakUsage, ProviderMark } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Constants
import { SESSIONS } from '../constants/sessions'

//Helpers
import { getUsageHref, toPeaks } from '../helpers'

//Hooks
import { useLoginUsage } from '@/hooks/use-login-usage'

//Type
import type { UsageProps } from '../types'

/**
 * One of a workspace's actions: how much of their plans the accounts it runs under have used, each
 * agent's by its mark and the percent of its fullest window. A tap shows all of it.
 */
export const WorkspaceUsage = (props: UsageProps) => {
  const styles = useThemedStyles(makeStyles)
  const router = useRouter()
  const workspace = props.workspace
  const name = workspace.name

  const logins = useMemo(() => workspaceLogins(workspace), [workspace])
  const usage = useLoginUsage(logins).usage
  const peaks = useMemo(() => toPeaks(usage, logins), [usage, logins])

  const handlePress = useCallback(() => router.push(getUsageHref(name)), [router, name])

  const stats = useMemo(
    () => (
      <View style={styles.stats}>
        {peaks.map((one) => (
          <View key={one.agent} style={styles.stat}>
            <ProviderMark provider={one.agent} size={13} />
            <PeakUsage percent={one.percent} />
          </View>
        ))}
      </View>
    ),
    [styles, peaks],
  )

  return (
    <ActionRow
      icon="chart"
      tone="body"
      label={SESSIONS.usage.label}
      hint={SESSIONS.usage.hint}
      trailing={stats}
      chevron
      onPress={handlePress}
    />
  )
}

const makeStyles = defineStyles((theme) => ({
  stats: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm2 },
  stat: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs },
}))
