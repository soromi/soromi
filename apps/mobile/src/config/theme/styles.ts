import { type ImageStyle, StyleSheet, type TextStyle, type ViewStyle } from 'react-native'

//Config
import { useTheme } from './provider'

//Type
import type { Theme } from './tokens'

export type NamedStyles<T> = {
  [P in keyof T]: ViewStyle | TextStyle | ImageStyle
}

/**
 * Wraps a style factory so its object literal is typed in context (`justifyContent: 'center'`
 * stays a literal, not a widened `string`) without callers writing `satisfies` themselves.
 */
export const defineStyles = <T extends NamedStyles<T>>(factory: (theme: Theme) => T) => factory

/**
 * Applies the current theme to a style factory defined outside the component, memoizing the
 * result. A component just calls `useThemedStyles(makeStyles)`.
 */
// The styles each factory gives for each theme, made once: a factory is a module's own, and a
// component drawn a hundred times over (a line of text, a row of a list) gets the one sheet instead
// of building its own every time it is put on screen.
// biome-ignore lint/suspicious/noExplicitAny: holds every factory's sheet, each read back as its own type
const made = new WeakMap<(theme: Theme) => any, WeakMap<Theme, any>>()

export const useThemedStyles = <
  // biome-ignore lint/suspicious/noExplicitAny: mirrors React Native's own StyleSheet.create constraint
  T extends NamedStyles<T> | NamedStyles<any>,
>(
  factory: (theme: Theme) => T,
): T => {
  const theme = useTheme()

  let byTheme = made.get(factory)
  if (!byTheme) {
    byTheme = new WeakMap()
    made.set(factory, byTheme)
  }
  let styles: T | undefined = byTheme.get(theme)
  if (!styles) {
    styles = StyleSheet.create(factory(theme)) as T
    byTheme.set(theme, styles)
  }

  return styles
}
