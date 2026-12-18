import { useMemo, useRef } from 'react'
import { Animated, KeyboardAvoidingView, Modal, Pressable, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

//Config
import { useTheme, useThemedStyles } from '@/config/theme'

//Components
import { Text } from '../text'

//Hooks
import { useRise } from './use-rise'

//Constants
import { SHEET } from './constants'

//Styles
import { makeStyles } from './styles'

//Type
import type { Props } from './types'

/**
 * A panel that rises from the bottom of the screen with a choice to make, over everything else.
 * A tap outside it, or the system's back gesture, asks to close it. It moves up with the
 * keyboard, for the ones that hold a text box.
 */
export const Sheet = (props: Props) => {
  const theme = useTheme()
  const styles = useThemedStyles(makeStyles)
  const insets = useSafeAreaInsets()
  const rise = useRise(props.visible)

  // What it held goes on showing while it leaves: whoever opened it may have let go of it already.
  const held = useRef({ title: props.title, children: props.children })
  if (props.visible) held.current = { title: props.title, children: props.children }

  // Clear of the home indicator.
  const inset = useMemo(
    () => ({ paddingBottom: Math.max(insets.bottom, theme.spacing.md) }),
    [insets.bottom, theme],
  )

  return (
    <Modal
      visible={rise.mounted}
      transparent
      animationType="none"
      // Drawn under the system bars, so the dimming covers the whole screen.
      statusBarTranslucent
      navigationBarTranslucent
      supportedOrientations={SHEET.orientations}
      onRequestClose={props.onClose}
    >
      <KeyboardAvoidingView behavior="padding" style={styles.root}>
        <Animated.View style={[styles.scrim, rise.scrim]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={SHEET.dismiss}
            style={styles.dismiss}
            onPress={props.onClose}
          />
        </Animated.View>
        <Animated.View style={[styles.card, inset, rise.card]}>
          <View style={styles.grip} />
          <Text variant="label" tone="muted" style={styles.title}>
            {held.current.title}
          </Text>
          <ScrollView keyboardShouldPersistTaps="handled">{held.current.children}</ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  )
}
