import { agentLabel, integrationStatusLabel, joinNames } from '@soromi/core'
import { View } from 'react-native'

//Components
import { ProviderMark, Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Constants
import { INTEGRATIONS } from '../constants/integrations'

//Type
import type { ConnectionRowProps } from '../types'

/** One account an integration is connected in: its agent, who uses it, and how it stands. */
export const ConnectionRow = (props: ConnectionRowProps) => {
  const styles = useThemedStyles(makeStyles)
  const { agent, account, item } = props.connection
  const badge = integrationStatusLabel(item)
  const used =
    props.used.length > 0 ? INTEGRATIONS.usedBy(joinNames(props.used)) : INTEGRATIONS.unused

  return (
    <View style={styles.row}>
      <ProviderMark provider={agent} size={18} />
      <View style={styles.text}>
        <Text variant="body" numberOfLines={1}>
          {account}
        </Text>
        {badge && (
          <Text variant="captionSemiBold" tone={INTEGRATIONS.tones[badge.tone]}>
            {badge.label}
          </Text>
        )}
        <Text variant="caption" tone="muted" numberOfLines={2}>
          {`${agentLabel(agent)} · ${used}`}
        </Text>
      </View>
    </View>
  )
}

const makeStyles = defineStyles((theme) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm2,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm2,
  },
  text: { flex: 1 },
}))
