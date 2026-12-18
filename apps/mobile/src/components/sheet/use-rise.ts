import { useEffect, useMemo, useRef, useState } from 'react'
import { Animated, Easing } from 'react-native'

//Hooks
import { useReducedMotion } from '@/hooks/use-reduced-motion'

//Constants
import { SHEET } from './constants'

/**
 * A sheet's way in and out: it rises as what is behind dims, and is kept up while it leaves. Where
 * the person asked for less movement it only fades.
 */
export const useRise = (visible: boolean) => {
  const still = useReducedMotion()
  const progress = useRef(new Animated.Value(0)).current
  const [mounted, setMounted] = useState(visible)

  useEffect(() => {
    if (visible) setMounted(true)
    const animation = Animated.timing(progress, {
      toValue: visible ? 1 : 0,
      duration: visible ? SHEET.enterMs : SHEET.leaveMs,
      easing: visible ? Easing.out(Easing.cubic) : Easing.in(Easing.quad),
      useNativeDriver: true,
    })
    animation.start(({ finished }) => {
      if (finished && !visible) setMounted(false)
    })

    return () => animation.stop()
  }, [visible, progress])

  const scrim = useMemo(() => ({ opacity: progress }), [progress])
  const card = useMemo(
    () =>
      still
        ? { opacity: progress }
        : {
            transform: [
              {
                translateY: progress.interpolate({
                  inputRange: [0, 1],
                  outputRange: [SHEET.rise, 0],
                }),
              },
            ],
            opacity: progress.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1] }),
          },
    [progress, still],
  )

  return { mounted: mounted || visible, scrim, card }
}
