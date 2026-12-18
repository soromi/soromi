import { integrationDetail, integrationStatusLabel } from '@soromi/core'
import { useCallback } from 'react'
import { Pressable, View } from 'react-native'

//Components
import { Icon, IntegrationTile, Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Constants
import { INTEGRATIONS } from '../constants/integrations'

//Helpers
import { getItemKey } from '../helpers'

//Type
import type { PressableStateCallbackType } from 'react-native'
import type { ItemRowProps } from '../types'

/** One of an agent's integrations: its mark and name, how it stands, and how it is reached. */
export const ItemRow = (props: ItemRowProps) => {
  const styles = useThemedStyles(makeStyles)
  const item = props.item
  const onOpen = props.onOpen
  const badge = integrationStatusLabel(item)
  const detail = [props.lead, item.project ?? integrationDetail(item)].filter(Boolean).join(' · ')

  const handlePress = useCallback(() => onOpen?.(getItemKey(item)), [onOpen, item])

  const getStyle = useCallback(
    (state: PressableStateCallbackType) => [styles.row, state.pressed && styles.pressed],
    [styles],
  )

  return (
    <Pressable
      accessibilityRole={onOpen ? 'button' : 'text'}
      disabled={!onOpen}
      style={getStyle}
      onPress={handlePress}
    >
      <IntegrationTile item={item} size={28} />
      <View style={styles.text}>
        <Text variant="body" numberOfLines={1}>
          {item.name}
        </Text>
        <Text variant="caption" tone="muted" numberOfLines={1}>
          {badge && (
            <Text variant="captionSemiBold" tone={INTEGRATIONS.tones[badge.tone]}>
              {`${badge.label} · `}
            </Text>
          )}
          {detail}
        </Text>
      </View>
      {onOpen && <Icon name="chevron-right" size={16} />}
    </Pressable>
  )
}

const makeStyles = defineStyles((theme) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm2,
    minHeight: theme.control.md,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
  },
  pressed: { backgroundColor: theme.surface.active },
  text: { flex: 1 },
}))
