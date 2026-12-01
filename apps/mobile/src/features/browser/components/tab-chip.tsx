import { browserTabLabel } from '@soromi/core'
import { useCallback, useMemo } from 'react'
import { Pressable } from 'react-native'

//Components
import { IconButton, Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Constants
import { BROWSER } from '../constants/browser'

//Type
import type { BrowserTabChipProps } from '../types'

/** One of a workspace's Browser tabs in the strip above them. The one on screen can be closed. */
export const BrowserTabChip = (props: BrowserTabChipProps) => {
  const styles = useThemedStyles(makeStyles)
  const id = props.tab.id
  const onSelect = props.onSelect
  const onClose = props.onClose
  const active = props.active

  const handleSelect = useCallback(() => onSelect(id), [onSelect, id])

  const handleClose = useCallback(() => onClose(id), [onClose, id])

  const state = useMemo(() => ({ selected: active }), [active])

  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={state}
      style={[styles.tab, active && styles.active]}
      onPress={handleSelect}
    >
      <Text variant="captionSemiBold" tone={active ? 'heading' : 'muted'} numberOfLines={1}>
        {browserTabLabel(props.tab)}
      </Text>
      {active && (
        <IconButton icon="close" size="sm" label={BROWSER.open.close} onPress={handleClose} />
      )}
    </Pressable>
  )
}

const makeStyles = defineStyles((theme) => ({
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
    minHeight: 32,
    maxWidth: 180,
    paddingHorizontal: theme.spacing.sm2,
    borderRadius: theme.borderRadius.sm,
  },
  active: { backgroundColor: theme.surface.active },
}))
