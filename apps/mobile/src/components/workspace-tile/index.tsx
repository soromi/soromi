import { workspaceInitials } from '@soromi/core'
import { useMemo } from 'react'
import { View } from 'react-native'

//Config
import { useThemedStyles } from '@/config/theme'

//Components
import { StatusDot } from '../status-dot'
import { Text } from '../text'

//Constants
import { WORKSPACE_TILE } from './constants'

//Helpers
import { withAlpha } from './helpers'

//Styles
import { makeStyles } from './styles'

//Type
import type { Props } from './types'

/** A workspace's letters on its colour, as the desktop's rail has them. */
export const WorkspaceTile = ({ size = 34, ...props }: Props) => {
  const styles = useThemedStyles(makeStyles)
  const color = props.color

  const tile = useMemo(
    () => [
      styles.tile,
      {
        width: size,
        height: size,
        borderRadius: Math.round(size * WORKSPACE_TILE.radius),
        backgroundColor: withAlpha(color, WORKSPACE_TILE.tint),
      },
    ],
    [styles, size, color],
  )
  const letters = useMemo(
    () => [
      styles.letters,
      { color, fontSize: Math.round(size * WORKSPACE_TILE.letters), lineHeight: size },
    ],
    [styles, size, color],
  )

  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={tile}>
      <Text style={letters} allowFontScaling={false}>
        {workspaceInitials(props.name, props.names)}
      </Text>
      {props.running && (
        <View style={styles.running}>
          <StatusDot status="thinking" />
        </View>
      )}
    </View>
  )
}
