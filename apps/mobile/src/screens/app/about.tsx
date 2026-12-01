import { useCallback } from 'react'
import { Linking, ScrollView } from 'react-native'

//Components
import { Button, Card, Text } from '@/components'

//Config
import { layout } from '@/config/layout'
import { defineStyles, useThemedStyles } from '@/config/theme'

//Features
import { AboutHero } from '@/features/settings/components/about-hero'
import { AboutRow } from '@/features/settings/components/about-row'

//Constants
import { SETTINGS } from '@/features/settings/constants/settings'

//Helpers
import { getHostDetail } from '@/features/settings/helpers'

//State
import { useDaemonHost, useDaemonVersion } from '@/states/daemon/daemon.state.hook'

/**
 * Which Soromi this is, as the desktop's About says it: this app's version over the backdrop, the
 * release the paired computer runs, and where to read how Soromi works.
 */
export const AboutScreen = () => {
  const styles = useThemedStyles(makeStyles)
  const host = useDaemonHost()
  const version = useDaemonVersion()

  const handleDocs = useCallback(() => void Linking.openURL(SETTINGS.about.docsUrl), [])

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <AboutHero />
      <Card>
        {host && version && (
          <AboutRow
            title={SETTINGS.about.computer(host.name)}
            detail={getHostDetail(host)}
            trailing={
              <Text variant="bodySm" tone="muted">
                {version}
              </Text>
            }
          />
        )}
        <AboutRow
          title={SETTINGS.about.docs}
          detail={SETTINGS.about.docsHint}
          trailing={
            <Button
              size="sm"
              variant="secondary"
              label={SETTINGS.about.docsOpen}
              onPress={handleDocs}
            />
          }
        />
      </Card>
    </ScrollView>
  )
}

const makeStyles = defineStyles((theme) => ({
  // Read in a column: on a wide screen it stops growing and sits in the middle.
  content: {
    width: '100%',
    maxWidth: layout.sheet,
    alignSelf: 'center',
    gap: theme.spacing.lg,
    padding: theme.spacing.lg,
  },
}))
