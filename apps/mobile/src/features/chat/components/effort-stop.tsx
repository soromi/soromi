import { useCallback, useMemo } from 'react'
import { Pressable, View } from 'react-native'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Constants
import { CHAT } from '../constants/chat'

//Type
import type { EffortStopProps } from '../types'

/** One level of the effort ladder. */
export const EffortStop = (props: EffortStopProps) => {
  const styles = useThemedStyles(makeStyles)
  const onPick = props.onPick
  const level = props.level
  const current = props.current

  const handlePress = useCallback(() => onPick(level), [onPick, level])
  const state = useMemo(() => ({ selected: current }), [current])

  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={props.label}
      accessibilityState={state}
      hitSlop={6}
      style={styles.stop}
      onPress={handlePress}
    >
      <View style={[styles.dot, props.reached && styles.reached, current && styles.current]} />
    </Pressable>
  )
}

const makeStyles = defineStyles((theme) => ({
  stop: {
    width: CHAT.run.stop,
    height: CHAT.run.stop,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: theme.borderRadius.round,
    backgroundColor: theme.border.default,
  },
  reached: { backgroundColor: theme.surface.action },
  current: { width: 18, height: 18 },
}))
