import { useEffect, useMemo, useRef } from 'react'
import { Animated, Easing, View } from 'react-native'

//Config
import { useThemedStyles } from '@/config/theme'

//Hooks
import { useReducedMotion } from '@/hooks/use-reduced-motion'

//Components
import { Text } from '../text'

//Constants
import { SHIMMER } from './constants'

//Helpers
import { getLetterGlow } from './helpers'

//Styles
import { makeStyles } from './styles'

//Type
import type { Props } from './types'

/** A word with a light sweeping across it, letter by letter: the agent is thinking. */
export const Shimmer = ({ variant = 'bodySm', ...props }: Props) => {
  const styles = useThemedStyles(makeStyles)
  const still = useReducedMotion()
  const progress = useRef(new Animated.Value(0)).current
  const text = props.text

  useEffect(() => {
    if (still) return
    const loop = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: SHIMMER.duration,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    )
    loop.start()

    return () => loop.stop()
  }, [progress, still])

  const letters = useMemo(
    () =>
      [...text].map((letter, index, all) => ({
        // A word's letters never move: their place is what each is known by.
        id: `${index}${letter}`,
        letter,
        style: { opacity: progress.interpolate(getLetterGlow(index, all.length)) },
      })),
    [text, progress],
  )

  if (still) return <Text variant={variant}>{text}</Text>

  return (
    <View accessible accessibilityLabel={text} style={styles.root}>
      {letters.map((one) => (
        <Animated.View key={one.id} style={one.style}>
          <Text variant={variant}>{one.letter}</Text>
        </Animated.View>
      ))}
    </View>
  )
}
