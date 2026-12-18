import { pullNumberOf, repoNameOf, searchPullRequests } from '@soromi/core'
import { useRouter } from 'expo-router'
import { useCallback, useMemo, useState } from 'react'
import { RefreshControl, SectionList, View } from 'react-native'

//Components
import { Text } from '@/components'

//Config
import { defineStyles, useTheme, useThemedStyles } from '@/config/theme'

//Components
import { PullEmpty } from './empty'
import { PullHead } from './head'
import { PullHeading } from './heading'
import { PullRow } from './row'

//Constants
import { REVIEW } from '../constants/review'

//Helpers
import { animateFold } from '@/hooks/fold'
import { getPullHref, getPullKey, toSections } from '../helpers'

//Hooks
import { useClock } from '@/hooks/use-clock'
import { usePulls } from '@/hooks/use-pulls'

//State
import { useDaemonWorkspaceColor } from '@/states/daemon/daemon.state.hook'

//Type
import type { PullGroupId } from '@soromi/core'
import type { PullRequestSummary } from '@soromi/protocol'
import type { SectionListData, SectionListRenderItemInfo } from 'react-native'
import type { PullListProps, PullSection } from '../types'

/**
 * The pull requests of a workspace's repository that concern the person, grouped by what they want
 * (to review, stuck, waiting, ready), found by text, number or link. One opens in full. Which
 * repository is shown is the changes' choice too.
 */
export const PullList = (props: PullListProps) => {
  const theme = useTheme()
  const styles = useThemedStyles(makeStyles)
  const router = useRouter()
  const workspace = props.workspace
  const color = useDaemonWorkspaceColor(workspace)
  const now = useClock()
  const pulls = usePulls(workspace)
  const [query, setQuery] = useState('')
  const [folded, setFolded] = useState<Partial<Record<PullGroupId, boolean>>>({})
  const list = pulls.list
  const folder = pulls.folder
  const repo = list?.repo ?? null

  const sections = useMemo(
    () => toSections(searchPullRequests(list?.pulls ?? [], query), folded),
    [list, query, folded],
  )

  const handleOpen = useCallback(
    (number: number) => router.push(getPullHref(workspace, folder, number)),
    [router, workspace, folder],
  )

  const handleToggle = useCallback((section: PullSection) => {
    animateFold()
    setFolded((current) => ({ ...current, [section.id]: section.open }))
  }, [])

  const renderItem = useCallback(
    (info: SectionListRenderItemInfo<PullRequestSummary, PullSection>) => (
      <PullRow pull={info.item} repo={repo} now={now} onOpen={handleOpen} />
    ),
    [repo, now, handleOpen],
  )

  const renderHeading = useCallback(
    (info: { section: SectionListData<PullRequestSummary, PullSection> }) => (
      <PullHeading section={info.section} onToggle={handleToggle} />
    ),
    [handleToggle],
  )

  const refreshControl = useMemo(
    () => (
      <RefreshControl
        refreshing={pulls.refreshing}
        tintColor={theme.text.muted}
        onRefresh={pulls.refresh}
      />
    ),
    [pulls.refreshing, pulls.refresh, theme],
  )

  const empty = useMemo(() => {
    if (!list || list.error) {
      return (
        <Text variant="bodySm" tone="muted" style={styles.message}>
          {list?.error ?? REVIEW.loading}
        </Text>
      )
    }

    return (
      <PullEmpty
        caughtUp={list.pulls.length === 0 && query.trim() === ''}
        color={color}
        repo={list.repo ? repoNameOf(list.repo) : null}
        query={query}
        asked={pullNumberOf(query)}
        onOpen={handleOpen}
      />
    )
  }, [list, styles, color, query, handleOpen])

  return (
    <View style={styles.root}>
      <PullHead
        workspace={workspace}
        folder={folder}
        repos={pulls.repos}
        repo={list?.repo}
        query={query}
        onQuery={setQuery}
        onSelect={pulls.select}
        onRefresh={pulls.refresh}
      />
      <SectionList
        sections={sections}
        keyExtractor={getPullKey}
        stickySectionHeadersEnabled={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={styles.list}
        refreshControl={refreshControl}
        renderItem={renderItem}
        renderSectionHeader={renderHeading}
        ListEmptyComponent={empty}
      />
    </View>
  )
}

const makeStyles = defineStyles((theme) => ({
  root: { flex: 1 },
  list: { flexGrow: 1, paddingBottom: theme.spacing.xl },
  message: { padding: theme.spacing.xl, textAlign: 'center' },
}))
