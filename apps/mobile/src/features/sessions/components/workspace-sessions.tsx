import { useCallback, useMemo, useState } from 'react'
import { Alert, SectionList, View } from 'react-native'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Components
import { WorkspaceActions } from './actions'
import { CardRow } from './card-row'
import { DayHeading } from './day-heading'
import { SessionMenu } from './menu'
import { NoSessions } from './no-sessions'
import { SessionRow } from './row'

//Constants
import { SESSIONS } from '../constants/sessions'

//Helpers
import { animateFold } from '@/hooks/fold'
import { getRowKey, toDayGroups } from '../helpers'

//Hooks
import { useClock } from '@/hooks/use-clock'
import { useLayout } from '@/hooks/use-layout'

//Services
import { LinkService } from '@/services/link'

//State
import { usePreferencesView } from '@/states/preferences/preferences.state.hook'
import { useSeenSessions } from '@/states/seen/seen.state.hook'

//Type
import type { SessionBucket } from '@soromi/core'
import type { SessionSummary } from '@soromi/protocol'
import type { SectionListData, SectionListRenderItemInfo } from 'react-native'
import type { DayGroup, SessionTarget, WorkspaceSessionsProps } from '../types'

/**
 * A workspace's screen: what can be done in it at the top (start a session, carry on an earlier
 * one, its usage), then its sessions by day, as rows or as cards, whichever the header's switch
 * was last left on. A day folds away at a tap, the idle sessions past today's can be closed
 * together, and a long press on a session offers its menu.
 */
export const WorkspaceSessions = (props: WorkspaceSessionsProps) => {
  const styles = useThemedStyles(makeStyles)
  const view = usePreferencesView()
  const fitting = useLayout().columns
  const now = useClock()
  const seen = useSeenSessions()
  const workspace = props.workspace
  const sessions = workspace.sessions
  const columns = view === 'grid' ? fitting : 1
  // The session that was long-pressed, while its menu is open.
  const [target, setTarget] = useState<SessionTarget | null>(null)
  // The days folded or opened by hand.
  const [folded, setFolded] = useState<Partial<Record<SessionBucket, boolean>>>({})

  const groups = useMemo(
    () => toDayGroups(sessions, seen, now, columns, folded),
    [sessions, seen, now, columns, folded],
  )

  const handleMenuClose = useCallback(() => setTarget(null), [])

  const handleToggle = useCallback((group: DayGroup) => {
    animateFold()
    setFolded((current) => ({ ...current, [group.id]: group.open }))
  }, [])

  const handleCloseAll = useCallback((group: DayGroup) => {
    const copy = SESSIONS.days.confirm
    const count = group.closable.length
    Alert.alert(copy.title(count), copy.message, [
      { text: copy.cancel, style: 'cancel' },
      {
        text: copy.confirm(count),
        style: 'destructive',
        onPress: () => {
          for (const session of group.closable) {
            LinkService.send({ type: 'close-session', session: session.id })
          }
        },
      },
    ])
  }, [])

  const renderRow = useCallback(
    (info: SectionListRenderItemInfo<SessionSummary[], DayGroup>) =>
      view === 'grid' ? (
        <CardRow
          sessions={info.item}
          peers={sessions}
          columns={columns}
          now={now}
          onMenu={setTarget}
        />
      ) : (
        // As a list, a row is one session.
        <SessionRow session={info.item[0]} peers={sessions} now={now} flush onMenu={setTarget} />
      ),
    [view, sessions, columns, now],
  )

  const renderHeading = useCallback(
    (info: { section: SectionListData<SessionSummary[], DayGroup> }) => (
      <DayHeading group={info.section} onToggle={handleToggle} onClose={handleCloseAll} />
    ),
    [handleToggle, handleCloseAll],
  )

  const header = useMemo(
    () => (
      <View style={styles.actions}>
        <WorkspaceActions workspace={workspace} />
      </View>
    ),
    [styles, workspace],
  )

  const empty = useMemo(() => <NoSessions workspace={workspace} />, [workspace])

  return (
    <>
      <SectionList
        sections={groups}
        keyExtractor={getRowKey}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={styles.list}
        renderItem={renderRow}
        renderSectionHeader={renderHeading}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
      />
      <SessionMenu target={target} onClose={handleMenuClose} />
    </>
  )
}

const makeStyles = defineStyles((theme) => ({
  list: { flexGrow: 1, paddingBottom: theme.spacing.xl },
  actions: { paddingHorizontal: theme.spacing.md, paddingTop: theme.spacing.sm2 },
}))
