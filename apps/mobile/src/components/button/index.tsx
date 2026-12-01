import { useCallback } from 'react'
import { Pressable } from 'react-native'

//Config
import { useThemedStyles } from '@/config/theme'

//Components
import { Text } from '../text'

//Helpers
import { getLabelTone, getLabelVariant } from './helpers'

//Styles
import { makeStyles } from './styles'

//Type
import type { PressableStateCallbackType } from 'react-native'
import type { Props } from './types'

/** A labelled, pressable action. */
export const Button = ({ size = 'md', variant = 'primary', ...props }: Props) => {
  const styles = useThemedStyles(makeStyles)
  const disabled = props.disabled
  const style = props.style

  const getStyle = useCallback(
    (state: PressableStateCallbackType) => [
      styles.base,
      styles[size],
      styles[variant],
      state.pressed && styles.pressed,
      disabled && styles.disabled,
      style,
    ],
    [styles, size, variant, disabled, style],
  )

  return (
    <Pressable
      accessibilityRole="button"
      hitSlop={8}
      disabled={props.disabled}
      style={getStyle}
      onPress={props.onPress}
    >
      {/* One line, always. Android's default line breaking measures a bold label a little
          narrower than it draws it, which cut off its last letters or pushed its last word onto a
          line the button has no room for; the simple one measures it as drawn. Centred, so if a
          phone still differs, the slack falls on both sides rather than as a gap on the right. */}
      <Text
        variant={getLabelVariant(size)}
        tone={getLabelTone(variant)}
        numberOfLines={1}
        textBreakStrategy="simple"
        style={styles.label}
      >
        {props.label}
      </Text>
    </Pressable>
  )
}
