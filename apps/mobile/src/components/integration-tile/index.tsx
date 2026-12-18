import { integrationBrand, integrationMark } from '@soromi/core'
import { useMemo } from 'react'
import { View } from 'react-native'
import { SvgXml } from 'react-native-svg'

//Config
import { useTheme, useThemedStyles } from '@/config/theme'

//Components
import { Text } from '../text'

//Constants
import { INTEGRATION_TILE } from './constants'
import { INTEGRATION_MARKS } from './marks.generated'

//Styles
import { makeStyles } from './styles'

//Type
import type { Props } from './types'

/**
 * What marks an integration, as on the desktop: a known one's own mark on its colour, whatever it
 * was named (artwork and data, not the theme's); any other, its initials on a neutral tile.
 */
export const IntegrationTile = ({ size = 34, ...props }: Props) => {
  const styles = useThemedStyles(makeStyles)
  const theme = useTheme()
  const item = props.item
  const brand = useMemo(() => integrationBrand(item), [item])
  const id = brand?.id ?? ''
  const xml = INTEGRATION_MARKS[INTEGRATION_TILE.marks[id] ?? id]
  const own = INTEGRATION_TILE.ownColors.includes(id)
  const tinted = brand !== undefined && !own
  const mark = Math.round(size * (own ? INTEGRATION_TILE.own : INTEGRATION_TILE.mark))

  const tile = useMemo(
    () => [
      styles.tile,
      { width: size, height: size, borderRadius: Math.round(size * INTEGRATION_TILE.radius) },
      tinted ? { backgroundColor: brand.color } : styles.neutral,
    ],
    [styles, size, tinted, brand],
  )
  const letters = useMemo(
    () => [
      styles.letters,
      {
        color: tinted ? brand.fg : theme.text.body,
        fontSize: Math.round(size * INTEGRATION_TILE.letters),
      },
    ],
    [styles, size, tinted, brand, theme],
  )

  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={tile}>
      {xml ? (
        <SvgXml xml={xml} width={mark} height={mark} fill={own ? undefined : brand?.fg} />
      ) : (
        <Text allowFontScaling={false} style={letters}>
          {integrationMark(item)}
        </Text>
      )}
    </View>
  )
}
