import { useEffect, useMemo, useRef } from 'react'
import { Animated, Easing } from 'react-native'

//Config
import { useThemedStyles } from '@/config/theme'

//Constants
import { STATUS_DOT } from './constants'

//Styles
import { makeStyles } from './styles'

//Type
import type { Props } from './types'

/** The ring that grows out of a dot and fades, over and over, for as long as it shows. */
export const Pulse = (props: Props) => {
  const styles = useThemedStyles(makeStyles)
  const progress = useRef(new Animated.Value(0)).current

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: STATUS_DOT.duration,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }),
    )
    loop.start()

    return () => loop.stop()
  }, [progress])

  const grow = useMemo(
    () => ({
      opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [STATUS_DOT.opacity, 0] }),
      transform: [
        { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [1, STATUS_DOT.scale] }) },
      ],
    }),
    [progress],
  )

  return <Animated.View style={[styles.dot, styles.ring, styles[props.status], grow]} />
}
