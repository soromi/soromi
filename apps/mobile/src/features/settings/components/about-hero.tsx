import { View } from 'react-native'

//Components
import { Backdrop, Logo, Text } from '@/components'

//Config
import { appConfig } from '@/config/app'
import { defineStyles, useThemedStyles } from '@/config/theme'

//Constants
import { SETTINGS } from '../constants/settings'

/**
 * The top of About: Soromi's mark on the grid-and-glow backdrop, with its name and this app's
 * version, as the desktop's About has it.
 */
export const AboutHero = () => {
  const styles = useThemedStyles(makeStyles)

  return (
    <View style={styles.root}>
      <Backdrop height={SETTINGS.about.heroHeight}>
        <View style={styles.body}>
          <View style={styles.tile}>
            <Logo size={34} />
          </View>
          <View style={styles.names}>
            <Text variant="title">{SETTINGS.about.name}</Text>
            {appConfig.version !== '' && (
              <Text variant="caption" tone="muted">
                {SETTINGS.about.version(appConfig.version)}
              </Text>
            )}
          </View>
        </View>
      </Backdrop>
    </View>
  )
}

const makeStyles = defineStyles((theme) => ({
  root: {
    overflow: 'hidden',
    borderWidth: theme.borderWidth.hairline,
    borderColor: theme.border.default,
    borderRadius: theme.borderRadius.lg,
  },
  body: { alignItems: 'center', gap: theme.spacing.sm2 },
  tile: {
    width: 72,
    height: 72,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: theme.borderWidth.hairline,
    borderColor: theme.border.default,
    borderRadius: theme.borderRadius.xl,
    backgroundColor: theme.surface.raised,
  },
  names: { alignItems: 'center', gap: theme.spacing.xxs },
}))
