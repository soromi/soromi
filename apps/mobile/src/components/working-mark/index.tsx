import { useEffect, useMemo, useRef } from 'react'
import { Animated, Easing, View } from 'react-native'

//Config
import { useThemedStyles } from '@/config/theme'

//Hooks
import { useReducedMotion } from '@/hooks/use-reduced-motion'

//Constants
import { WORKING_MARK } from './constants'

//Helpers
import { getPixelSteps } from './helpers'

//Styles
import { makeStyles } from './styles'

/**
 * The mark beside "the agent is working", the desktop's: nine pixels with a spark running around
 * the outer ring, for as long as it shows. The middle one just sits there, dimly.
 */
export const WorkingMark = () => {
  const styles = useThemedStyles(makeStyles)
  const still = useReducedMotion()
  const progress = useRef(new Animated.Value(0)).current

  useEffect(() => {
    if (still) return
    const loop = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: WORKING_MARK.duration,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    )
    loop.start()

    return () => loop.stop()
  }, [progress, still])

  const pixels = useMemo(
    () =>
      WORKING_MARK.phases.map((phase) => {
        if (phase === null) return { id: 'middle', style: { opacity: WORKING_MARK.middle } }
        const opacity = still
          ? WORKING_MARK.still
          : progress.interpolate(getPixelSteps(phase, WORKING_MARK.levels))

        return { id: String(phase), style: { opacity } }
      }),
    [progress, still],
  )

  return (
    <View style={styles.mark}>
      {pixels.map((pixel) => (
        <Animated.View key={pixel.id} style={[styles.pixel, pixel.style]} />
      ))}
    </View>
  )
}
