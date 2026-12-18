import { useMemo } from 'react'
import { View } from 'react-native'

//Components
import { Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Type
import type { WorkspaceChipProps } from '../types'

/** A workspace's name and colour, at the end of a row that lists sessions from several. */
export const WorkspaceChip = (props: WorkspaceChipProps) => {
  const styles = useThemedStyles(makeStyles)
  const color = props.color
  const square = useMemo(() => [styles.square, { backgroundColor: color }], [styles, color])

  return (
    <View style={styles.root}>
      <View style={square} />
      <Text variant="caption" tone="muted" numberOfLines={1} style={styles.name}>
        {props.name}
      </Text>
    </View>
  )
}

const makeStyles = defineStyles((theme) => ({
  root: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
    maxWidth: '40%',
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: theme.spacing.xxs,
    borderRadius: theme.borderRadius.sm,
    backgroundColor: theme.surface.active,
  },
  square: { width: 8, height: 8, borderRadius: 2 },
  name: { flexShrink: 1 },
}))
