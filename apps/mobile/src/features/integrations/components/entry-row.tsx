import { directoryLine } from '@soromi/core'
import { useCallback } from 'react'
import { Pressable, View } from 'react-native'

//Components
import { Icon, IntegrationTile, Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Constants
import { INTEGRATIONS } from '../constants/integrations'

//Type
import type { PressableStateCallbackType } from 'react-native'
import type { EntryRowProps } from '../types'

/** One integration: its mark and name, and the accounts it is connected in, or what it wants. */
export const EntryRow = (props: EntryRowProps) => {
  const styles = useThemedStyles(makeStyles)
  const entry = props.entry
  const onOpen = props.onOpen
  const line = directoryLine(entry)

  const handlePress = useCallback(() => onOpen(entry.key), [onOpen, entry.key])

  const getStyle = useCallback(
    (state: PressableStateCallbackType) => [styles.row, state.pressed && styles.pressed],
    [styles],
  )

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={INTEGRATIONS.open}
      style={getStyle}
      onPress={handlePress}
    >
      <IntegrationTile item={entry.sample} size={36} />
      <View style={styles.text}>
        <Text variant="body" numberOfLines={1}>
          {entry.name}
        </Text>
        <Text variant="bodySm" tone={line.warn ? 'warn' : 'muted'} numberOfLines={1}>
          {line.text}
        </Text>
      </View>
      <Icon name="chevron-right" size={16} />
    </Pressable>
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
  pressed: { backgroundColor: theme.surface.active },
  text: { flex: 1 },
}))
