import { useCallback, useMemo, useState } from 'react'
import { SectionList } from 'react-native'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Components
import { AttentionList } from './attention'
import { SessionsEmpty } from './empty'
import { FoundList } from './found'
import { WorkspaceHeading } from './heading'
import { SessionMenu } from './menu'
import { SessionRow } from './row'
import { RunningLine } from './running'
import { SessionSearch } from './search'
import { WorkspaceMenu } from './workspace-menu'

//Helpers
import { getAttention, getSessionKey, toSections } from '../helpers'

//Hooks
import { useClock } from '@/hooks/use-clock'

//State
import { useDaemonReady, useDaemonWorkspaces } from '@/states/daemon/daemon.state.hook'
import { useLinkOnline } from '@/states/link/link.state.hook'
import { useSeenSessions } from '@/states/seen/seen.state.hook'
import { useWorkspaceCollapsed } from '@/states/workspace/workspace.state.hook'

//Type
import type { SessionSummary } from '@soromi/protocol'
import type { SectionListData, SectionListRenderItemInfo } from 'react-native'
import type { ListProps, SessionSection, SessionTarget } from '../types'

/**
 * Every workspace on the computer and its sessions, live: a wide screen's sessions column, as the
 * desktop's sidebar: what needs the person first, with a search over every one's sessions. A
 * workspace folds away at a tap on its name, its heading starts a session
 * and offers the rest, and a long press on a session offers its menu.
 */
export const SessionList = (props: ListProps) => {
  const styles = useThemedStyles(makeStyles)
  const online = useLinkOnline()
  const workspaces = useDaemonWorkspaces()
  const ready = useDaemonReady()
  const collapsed = useWorkspaceCollapsed()
  const seen = useSeenSessions()
  const active = props.active
  const [query, setQuery] = useState('')
  const searching = query.trim() !== ''
  const now = useClock()
  // The session that was long-pressed, while its menu is open.
  const [target, setTarget] = useState<SessionTarget | null>(null)
  // The workspace whose dots were tapped, while its menu is open.
  const [menu, setMenu] = useState<string | null>(null)

  const sections = useMemo(() => toSections(workspaces, collapsed), [workspaces, collapsed])

  const names = useMemo(() => workspaces.map((workspace) => workspace.name), [workspaces])
  // The one open beside the list is in front of the person already.
  const attention = useMemo(
    () => getAttention(workspaces, seen).filter((item) => item.session.id !== active),
    [workspaces, seen, active],
  )

  const handleMenuClose = useCallback(() => setTarget(null), [])
  const handleWorkspaceMenuClose = useCallback(() => setMenu(null), [])

  const renderItem = useCallback(
    (info: SectionListRenderItemInfo<SessionSummary, SessionSection>) => (
      <SessionRow
        session={info.item}
        peers={info.section.workspace.sessions}
        active={info.item.id === active}
        now={now}
        onMenu={setTarget}
      />
    ),
    [active, now],
  )

  const renderHeading = useCallback(
    (info: { section: SectionListData<SessionSummary, SessionSection> }) => (
      <WorkspaceHeading
        workspace={info.section.workspace}
        names={names}
        open={info.section.open}
        onMore={setMenu}
      />
    ),
    [names],
  )

  const header = useMemo(
    () =>
      workspaces.length > 0 ? (
        <>
          <SessionSearch query={query} onChange={setQuery} />
          {searching ? (
            <FoundList query={query} workspaces={workspaces} now={now} onMenu={setTarget} />
          ) : (
            <>
              <AttentionList items={attention} now={now} onMenu={setTarget} />
              <RunningLine workspaces={workspaces} />
            </>
          )}
        </>
      ) : null,
    [workspaces, attention, now, query, searching],
  )

  const empty = useMemo(() => <SessionsEmpty online={online} ready={ready} />, [online, ready])

  return (
    <>
      <SectionList
        sections={searching ? [] : sections}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        keyExtractor={getSessionKey}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={styles.list}
        renderItem={renderItem}
        renderSectionHeader={renderHeading}
        ListHeaderComponent={header}
        ListEmptyComponent={searching ? null : empty}
      />
      <SessionMenu target={target} onClose={handleMenuClose} />
      <WorkspaceMenu workspace={menu} onClose={handleWorkspaceMenuClose} />
    </>
  )
}

const makeStyles = defineStyles((theme) => ({
  list: { flexGrow: 1, paddingBottom: theme.spacing.xl },
}))
