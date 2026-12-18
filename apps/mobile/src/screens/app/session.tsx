import { Stack, useIsFocused, useLocalSearchParams, useRouter } from 'expo-router'
import { useCallback, useMemo, useState } from 'react'
import { FlatList, View } from 'react-native'

//Components
import { KeyboardView, ProviderMark, Segmented } from '@/components'

//Config
import { layout } from '@/config/layout'
import { defineStyles, useThemedStyles } from '@/config/theme'

//Features
import { Composer } from '@/features/chat/components/composer'
import { LoadEarlier } from '@/features/chat/components/earlier'
import { ChatEmpty } from '@/features/chat/components/empty'
import { NewChatField, WorkingField } from '@/features/chat/components/field'
import { ChatRow } from '@/features/chat/components/row'
import { StreamingReply } from '@/features/chat/components/streaming'
import { ChatTray } from '@/features/chat/components/tray'
import { WorkingIndicator } from '@/features/chat/components/working'
import { ControlBar } from '@/features/layout/components/control-bar'
import { LinkBanner } from '@/features/layout/components/link-banner'
import { ScreenHeader } from '@/features/layout/components/screen-header'
import { PanelTabs } from '@/features/panel/components/tabs'
import { TerminalPane } from '@/features/terminal/components/pane'
import { UsageLine } from '@/features/usage/components/line'

//Constants
import { TERMINAL } from '@/features/terminal/constants/terminal'

//Helpers
import { getPanelHref, getRowKey, toRows } from '@/features/chat/helpers'
import { getHeaderActions, getHeaderTitle } from '@/features/layout/helpers'

//Hooks
import { useAttach } from '@/features/chat/hooks/use-attach'
import { useChatFiles } from '@/features/chat/hooks/use-chat-files'
import { useScreenOn } from '@/features/chat/hooks/use-screen-on'
import { useTurnClock } from '@/features/chat/hooks/use-turn-clock'
import { useLayout } from '@/hooks/use-layout'
import { useSeeing } from '@/hooks/use-viewed'

//Screens
import { PanelPane } from '@/screens/shared/panel-pane'

//State
import {
  useDaemonApprovals,
  useDaemonChat,
  useDaemonHasEarlier,
  useDaemonInControl,
  useDaemonReplying,
  useDaemonSession,
  useDaemonWorkspaceName,
} from '@/states/daemon/daemon.state.hook'
import { useLinkOnline } from '@/states/link/link.state.hook'

//Type
import type { ChatRow as Row } from '@soromi/core'
import type { ListRenderItemInfo } from 'react-native'
import type { PanelView } from '@/features/panel/types'
import type { TerminalView } from '@/features/terminal/types'

/**
 * One session's conversation, drawn as the desktop draws it: messages, tool calls that open to
 * their output or diff (a long run of them folded into one line), and the agent's reasoning, live,
 * with a box to send the next message. The header has the session's files, skills, changes, pull requests
 * and terminals as icons, each opening the panel there: a screen of its own on a phone, a pane beside
 * the conversation on a tablet.
 */
export const SessionScreen = () => {
  const styles = useThemedStyles(makeStyles)
  const { id } = useLocalSearchParams<{ id: string }>()
  const session = useDaemonSession(id)
  const events = useDaemonChat(id)
  const replying = useDaemonReplying(id)
  const approvals = useDaemonApprovals(id)
  const hasEarlier = useDaemonHasEarlier(id)
  const workspace = useDaemonWorkspaceName(id)
  const focused = useIsFocused()
  const inControl = useDaemonInControl()
  const online = useLinkOnline()
  const router = useRouter()
  const screen = useLayout()
  const wide = screen.wide
  // The panel as a pane beside the conversation, which is how a wide screen shows it: the view it
  // is on, or `null` while it is closed.
  const [panel, setPanel] = useState<PanelView | null>(null)
  // A session that runs in a terminal can be read as a conversation or used as the terminal it is.
  const [view, setView] = useState<TerminalView>(TERMINAL.initial)

  useAttach(id)
  useChatFiles(id)
  useSeeing(session)

  const chat = session?.mode === 'chat'
  const working = session?.status === 'thinking'
  const since = useTurnClock(id, working)
  useScreenOn(id, working)
  const tokens = session?.context_tokens ?? null
  // A tool call waiting for an answer says more than "working" does.
  const waiting = (approvals?.length ?? 0) > 0
  const loaded = events?.length ?? 0
  const title = session?.title ?? session?.topic ?? session?.account ?? ''

  // The reply streaming in is not one of the rows: it draws itself under them (`StreamingReply`),
  // so a piece of it arriving redraws that and not this screen.
  const rows = useMemo(() => toRows(events, ''), [events])
  const blank = rows.length === 0 && !replying

  const handlePanel = useCallback(
    (view: PanelView) => {
      if (wide) setPanel(view)
      else router.push(getPanelHref(id, view))
    },
    [wide, router, id],
  )

  const handlePanelClose = useCallback(() => setPanel(null), [])

  const handleView = useCallback((next: string) => setView(next as TerminalView), [])

  const showsTerminal = session?.mode === 'terminal' && view === 'terminal'

  // On a phone the navigator's header: the title, the way back, and the panel's views, each
  // opening it there. On a wide screen the app draws the top row itself (see below), so that the
  // panel can open beside it on the same line.
  const options = useMemo(
    () => ({
      ...getHeaderTitle(title),
      headerShown: !wide,
      ...getHeaderActions(() => (
        <PanelTabs active={null} workspace={workspace} onSelect={handlePanel} />
      )),
    }),
    [title, wide, workspace, handlePanel],
  )

  const agent = session?.agent
  // The title at the left with its provider's mark, as on the desktop, and the panel's views at
  // the right until the panel is up: then it has them itself, on this line.
  const header = useMemo(
    () =>
      wide ? (
        <ScreenHeader title={title} leading={agent ? <ProviderMark provider={agent} /> : null}>
          {!panel && <PanelTabs active={null} workspace={workspace} onSelect={handlePanel} />}
        </ScreenHeader>
      ) : null,
    [wide, title, agent, panel, workspace, handlePanel],
  )

  const renderItem = useCallback((info: ListRenderItemInfo<Row>) => <ChatRow row={info.item} />, [])

  // The far end of an inverted list is the top of the conversation.
  const earlier = useMemo(
    () => (hasEarlier ? <LoadEarlier session={id} loaded={loaded} /> : null),
    [hasEarlier, id, loaded],
  )

  // Over the box, as a tab coming out of it: what waits on the conversation besides the next
  // message (the context filling, agents at work, tool calls to answer, queued messages).
  const subagents = session?.subagents
  const queued = session?.queued
  const paused = session?.queuePaused ?? false
  const model = session?.model ?? null
  const tray = useMemo(
    () =>
      agent ? (
        <ChatTray
          session={id}
          agent={agent}
          model={model}
          tokens={tokens}
          agents={subagents}
          approvals={approvals}
          queued={queued}
          paused={paused}
          inControl={inControl}
          online={online}
          working={working}
        />
      ) : null,
    [id, agent, model, tokens, subagents, approvals, queued, paused, inControl, online, working],
  )

  // Under the box, as the desktop's status bar: how much of their plans the agents have used.
  const usage = useMemo(
    () => (workspace ? <UsageLine workspace={workspace} session={id} /> : null),
    [workspace, id],
  )

  // The near end of an inverted list is the bottom of the conversation.
  const status = useMemo(
    () => (working && !waiting ? <WorkingIndicator since={since} tokens={tokens} /> : null),
    [working, waiting, since, tokens],
  )

  // The reply streaming in, then the status, under the newest message.
  const latest = useMemo(
    () =>
      replying ? (
        <View style={styles.latest}>
          <StreamingReply session={id} />
          {status}
        </View>
      ) : (
        status
      ),
    [replying, id, status, styles],
  )

  return (
    <View style={styles.root}>
      <View style={styles.main}>
        {header}
        <KeyboardView style={styles.chat}>
          <Stack.Screen options={options} />
          <LinkBanner />
          <ControlBar />
          {session?.mode === 'terminal' && (
            <View style={styles.views}>
              <Segmented options={TERMINAL.views} value={view} onChange={handleView} />
            </View>
          )}
          {session?.mode === 'terminal' && view === 'terminal' && <TerminalPane session={id} />}
          <View style={[styles.column, showsTerminal && styles.hidden]}>
            {blank && chat && !working && workspace && (
              <NewChatField workspace={workspace} active={focused} />
            )}
            {blank ? (
              // Kept out of the list: an inverted list draws its own empty state upside down.
              <View style={styles.empty}>
                <ChatEmpty chat={chat} />
                {status}
              </View>
            ) : (
              <FlatList
                inverted
                data={rows}
                keyExtractor={getRowKey}
                contentContainerStyle={styles.list}
                keyboardShouldPersistTaps="handled"
                renderItem={renderItem}
                ListHeaderComponent={latest}
                ListFooterComponent={earlier}
              />
            )}
            <View>
              {working && chat && <WorkingField active={focused} />}
              <Composer
                session={id}
                workspace={workspace ?? ''}
                chat={chat}
                working={working}
                inControl={inControl}
                online={online}
                header={tray}
                footer={usage}
              />
            </View>
          </View>
        </KeyboardView>
      </View>
      {wide && panel && (
        <PanelPane
          session={id}
          view={panel}
          docked={screen.docked}
          onView={setPanel}
          onClose={handlePanelClose}
        />
      )}
    </View>
  )
}

const makeStyles = defineStyles((theme) => ({
  root: { flex: 1, flexDirection: 'row', backgroundColor: theme.surface.page },
  main: { flex: 1 },
  chat: { flex: 1 },
  // A conversation is read in a column: on a wide screen it stops growing and sits in the middle.
  column: { flex: 1, width: '100%', maxWidth: layout.column, alignSelf: 'center' },
  // The conversation keeps its place (and its scroll) behind the terminal.
  hidden: { display: 'none' },
  views: { paddingHorizontal: theme.spacing.md, paddingVertical: theme.spacing.sm },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  // As far apart as the rows of the list are.
  latest: { gap: theme.spacing.sm2 },
  list: {
    flexGrow: 1,
    gap: theme.spacing.sm2,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm2,
  },
}))
