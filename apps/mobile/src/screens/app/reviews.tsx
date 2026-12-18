import { Stack, useLocalSearchParams } from 'expo-router'
import { useMemo } from 'react'

//Components
import { KeyboardView } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Features
import { LinkBanner } from '@/features/layout/components/link-banner'
import { PullList } from '@/features/review/components/list'

//Constants
import { REVIEW } from '@/features/review/constants/review'

//Helpers
import { getHeaderTitle } from '@/features/layout/helpers'

/** A workspace's pull requests as a screen of their own, reached from the workspace's. */
export const ReviewsScreen = () => {
  const styles = useThemedStyles(makeStyles)
  const params = useLocalSearchParams<{ name: string }>()

  const options = useMemo(() => getHeaderTitle(REVIEW.title), [])

  return (
    <KeyboardView style={styles.root}>
      <Stack.Screen options={options} />
      <LinkBanner />
      <PullList workspace={params.name} />
    </KeyboardView>
  )
}

const makeStyles = defineStyles((theme) => ({
  root: { flex: 1, backgroundColor: theme.surface.page },
}))
