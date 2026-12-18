import { Stack, useLocalSearchParams } from 'expo-router'
import { useMemo } from 'react'
import { View } from 'react-native'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Features
import { LinkBanner } from '@/features/layout/components/link-banner'
import { PullDetail } from '@/features/review/components/detail'

//Helpers
import { getHeaderTitle } from '@/features/layout/helpers'
import { getPullName, toPullNumber } from '@/features/review/helpers'

//State
import { useWorkspacePulls } from '@/states/workspace/workspace.state.hook'

/** One pull request of a workspace's repository: its description, its remarks, and reviewing it. */
export const PullScreen = () => {
  const styles = useThemedStyles(makeStyles)
  const params = useLocalSearchParams<{ name: string; folder?: string; number?: string }>()
  const folder = params.folder ?? ''
  const number = toPullNumber(params.number)
  const repo = useWorkspacePulls(params.name, folder)?.repo

  const options = useMemo(() => getHeaderTitle(getPullName(repo, number)), [repo, number])

  return (
    <View style={styles.root}>
      <Stack.Screen options={options} />
      <LinkBanner />
      <PullDetail workspace={params.name} folder={folder} number={number} />
    </View>
  )
}

const makeStyles = defineStyles((theme) => ({
  root: { flex: 1, backgroundColor: theme.surface.page },
}))
