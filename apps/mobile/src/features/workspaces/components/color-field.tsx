import { PREVIEW_FIELD, WORKSPACE_COLORS } from '@soromi/core'
import { useIsFocused } from 'expo-router'
import { useMemo } from 'react'
import { View } from 'react-native'

//Components
import { DotField, Text, WorkspaceTile } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Components
import { ColorSwatch } from './color-swatch'

//Constants
import { WORKSPACES } from '../constants/workspaces'

//Helpers
import { toSwatches } from '../helpers'

//Type
import type { ColorFieldProps } from '../types'

/**
 * A workspace's colour, shown as the app wears it (its tile, and a new chat's field of dots), with
 * the colours to give it. One chosen on the desktop that is none of them is kept among them.
 */
export const ColorField = (props: ColorFieldProps) => {
  const styles = useThemedStyles(makeStyles)
  const focused = useIsFocused()
  const color = props.color
  const swatches = useMemo(() => toSwatches(WORKSPACE_COLORS, color), [color])

  return (
    <View style={styles.card}>
      <View style={styles.preview}>
        <DotField color={color} preset={PREVIEW_FIELD} active={focused} />
        <WorkspaceTile name={props.name} color={color} names={props.names} size={38} />
        <View style={styles.box}>
          <Text variant="caption" tone="muted">
            {WORKSPACES.color.preview}
          </Text>
        </View>
      </View>
      <View accessibilityRole="radiogroup" style={styles.swatches}>
        {swatches.map((swatch) => (
          <ColorSwatch
            key={swatch.hex}
            color={swatch.hex}
            label={swatch.label}
            selected={swatch.hex === color}
            onSelect={props.onChange}
          />
        ))}
      </View>
    </View>
  )
}

const makeStyles = defineStyles((theme) => ({
  card: {
    overflow: 'hidden',
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.surface.raised,
  },
  preview: {
    height: WORKSPACES.color.height,
    justifyContent: 'space-between',
    padding: theme.spacing.md,
    overflow: 'hidden',
    backgroundColor: theme.surface.page,
  },
  box: {
    alignSelf: 'center',
    width: '86%',
    minHeight: theme.control.sm,
    justifyContent: 'center',
    paddingHorizontal: theme.spacing.sm2,
    borderWidth: theme.borderWidth.hairline,
    borderColor: theme.border.default,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.surface.page,
  },
  swatches: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    paddingHorizontal: theme.spacing.sm2,
    paddingVertical: theme.spacing.sm2,
  },
}))
