import { useCallback, useMemo } from 'react'
import { Pressable, View } from 'react-native'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Type
import type { ColorSwatchProps } from '../types'

/** One colour to give a workspace; the one it has is ringed. */
export const ColorSwatch = (props: ColorSwatchProps) => {
  const styles = useThemedStyles(makeStyles)
  const onSelect = props.onSelect
  const color = props.color
  const selected = props.selected

  const handlePress = useCallback(() => onSelect(color), [onSelect, color])
  const state = useMemo(() => ({ selected }), [selected])
  const ring = useMemo(
    () => [styles.ring, selected && { borderColor: color }],
    [styles, selected, color],
  )
  const fill = useMemo(() => [styles.fill, { backgroundColor: color }], [styles, color])

  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={props.label}
      accessibilityState={state}
      hitSlop={4}
      style={ring}
      onPress={handlePress}
    >
      <View style={fill} />
    </Pressable>
  )
}

const makeStyles = defineStyles((theme) => ({
  ring: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: theme.surface.clear,
    borderRadius: theme.borderRadius.md,
  },
  fill: { width: 22, height: 22, borderRadius: theme.borderRadius.sm },
}))
