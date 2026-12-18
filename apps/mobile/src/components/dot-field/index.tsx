import { dotFieldAt } from '@soromi/core'
import { GLView } from 'expo-gl'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Animated, AppState, View } from 'react-native'

//Config
import { useThemedStyles } from '@/config/theme'

//Hooks
import { useReducedMotion } from '@/hooks/use-reduced-motion'

//Constants
import { DOT_FIELD } from './constants'

//Helpers
import { drawField, isDue, makeDrawing, toRgb } from './helpers'

//Styles
import { makeStyles } from './styles'

//Type
import type { ExpoWebGLRenderingContext } from 'expo-gl'
import type { LayoutChangeEvent } from 'react-native'
import type { Drawing, Props, Size } from './types'

/**
 * A field of small dots in a colour, dense where its preset puts them and fading away from there,
 * with a bright spot that drifts: the texture behind a new chat, an agent at work, an empty place.
 * The desktop's, drawn by the graphics processor over whatever holds it, under that one's content.
 *
 * It stands still where the person asked the phone for less movement, while the app is not on
 * screen, and while it is not `active`. Decorative only: touches and screen readers pass it by.
 */
export const DotField = ({ active = true, ...props }: Props) => {
  const styles = useThemedStyles(makeStyles)
  const still = useReducedMotion()
  const [size, setSize] = useState<Size | null>(null)
  const [drawing, setDrawing] = useState<Drawing | null>(null)
  const [shown, setShown] = useState(AppState.currentState !== 'background')
  const opacity = useRef(new Animated.Value(0)).current
  // How long it has been moving: kept across a pause, so it goes on from where it stood.
  const elapsed = useRef(0)
  const color = props.color
  const preset = props.preset

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) =>
      setShown(state !== 'background'),
    )

    return () => subscription.remove()
  }, [])

  const rgb = useMemo(() => toRgb(color), [color])
  // Drawn anew when its box changes size: not every platform resizes what is drawn on with it.
  const key = size ? `${Math.round(size.width)}x${Math.round(size.height)}` : ''

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout
    setSize(width > 0 && height > 0 ? { width, height } : null)
  }, [])

  const handleCreate = useCallback(
    (gl: ExpoWebGLRenderingContext) => setDrawing(makeDrawing(gl)),
    [],
  )

  // Comes up once there is something drawn. A field remade for another size comes up again.
  useEffect(() => {
    if (!drawing) return
    opacity.setValue(0)
    const animation = Animated.timing(opacity, {
      toValue: 1,
      duration: DOT_FIELD.fadeMs,
      useNativeDriver: true,
    })
    animation.start()

    return () => animation.stop()
  }, [drawing, opacity])

  useEffect(() => {
    if (!drawing || !size || !shown) return
    const draw = () =>
      drawField(
        drawing,
        size,
        rgb,
        dotFieldAt(preset ?? {}, size.width, size.height, elapsed.current),
      )
    draw()
    if (still || !active) return
    let request = 0
    let last = Date.now()
    const step = () => {
      const now = Date.now()
      if (isDue(now, last)) {
        elapsed.current += (now - last) / 1000
        last = now
        draw()
      }
      request = requestAnimationFrame(step)
    }
    request = requestAnimationFrame(step)

    return () => cancelAnimationFrame(request)
  }, [drawing, size, shown, still, active, rgb, preset])

  const fade = useMemo(() => [styles.view, { opacity }], [styles, opacity])

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[styles.root, props.style]}
      onLayout={handleLayout}
    >
      {size && (
        <Animated.View style={fade}>
          <GLView key={key} style={styles.view} msaaSamples={0} onContextCreate={handleCreate} />
        </Animated.View>
      )}
    </View>
  )
}
