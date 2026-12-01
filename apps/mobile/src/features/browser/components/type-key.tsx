import { useCallback } from 'react'
import { Pressable } from 'react-native'

//Components
import { Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Type
import type { PressableStateCallbackType } from 'react-native'
import type { TypeKeyProps } from '../types'

/** A key sent to the page as it is. */
export const TypeKey = (props: TypeKeyProps) => {
  const styles = useThemedStyles(makeStyles)
  const key = props.item.key
  const onPress = props.onPress

  const handlePress = useCallback(() => onPress(key), [onPress, key])

  const getStyle = useCallback(
    (state: PressableStateCallbackType) => [styles.key, state.pressed && styles.pressed],
    [styles],
  )

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.item.hint}
      style={getStyle}
      onPress={handlePress}
    >
      <Text variant="bodySm">{props.item.label}</Text>
    </Pressable>
  )
}

const makeStyles = defineStyles((theme) => ({
  key: {
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 40,
    height: theme.control.sm,
    paddingHorizontal: theme.spacing.sm,
    borderRadius: theme.borderRadius.sm,
    backgroundColor: theme.surface.active,
  },
  pressed: { opacity: 0.7 },
}))
