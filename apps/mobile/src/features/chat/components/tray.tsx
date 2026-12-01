import { contextPercent, isContextFilling } from '@soromi/core'
import { useCallback, useMemo, useState } from 'react'
import { View } from 'react-native'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Components
import { Agents } from './agents'
import { Approval } from './approval'
import { ContextBanner } from './context'
import { ServerQuestion } from './question'
import { Queue } from './queue'

//State
import { useDaemonContextLimit } from '@/states/daemon/daemon.state.hook'

//Type
import type { TrayPart, TrayProps } from '../types'

/**
 * What stands over the message box, as one tab coming out of its top edge, as the desktop draws
 * it: the context warning, the agents at work, the tool calls and MCP servers' questions waiting
 * for an answer, and the queued messages, each kept apart from the next by a hairline. With none of them up, nothing is drawn.
 */
export const ChatTray = (props: TrayProps) => {
  const styles = useThemedStyles(makeStyles)
  const limit = useDaemonContextLimit(props.agent, props.model)
  const [dismissed, setDismissed] = useState(false)
  const session = props.session
  const tokens = props.tokens
  const agents = props.agents
  const approvals = props.approvals
  const queued = props.queued
  const paused = props.paused
  const inControl = props.inControl
  const online = props.online
  const working = props.working

  const handleDismiss = useCallback(() => setDismissed(true), [])

  const parts = useMemo(() => {
    const list: TrayPart[] = []
    if (!dismissed && tokens !== null && isContextFilling(tokens, limit)) {
      list.push({
        key: 'context',
        node: (
          <ContextBanner
            session={session}
            percent={contextPercent(tokens, limit)}
            enabled={inControl && online && !working}
            onDismiss={handleDismiss}
          />
        ),
      })
    }
    if (agents && agents.length > 0) {
      list.push({
        key: 'agents',
        node: <Agents session={session} agents={agents} enabled={inControl} />,
      })
    }
    for (const approval of approvals ?? []) {
      list.push({
        key: `approval-${approval.id}`,
        node: approval.form ? (
          <ServerQuestion session={session} approval={approval} enabled={inControl} />
        ) : (
          <Approval session={session} approval={approval} enabled={inControl} />
        ),
      })
    }
    if (queued && queued.length > 0) {
      list.push({
        key: 'queue',
        node: (
          <Queue session={session} queued={queued} paused={paused} enabled={inControl && online} />
        ),
      })
    }
    return list
  }, [
    session,
    tokens,
    limit,
    dismissed,
    agents,
    approvals,
    queued,
    paused,
    inControl,
    online,
    working,
    handleDismiss,
  ])

  if (parts.length === 0) return null

  return (
    <View style={styles.tab}>
      {parts.map((part, index) => (
        <View key={part.key} style={index > 0 && styles.divided}>
          {part.node}
        </View>
      ))}
    </View>
  )
}

const makeStyles = defineStyles((theme) => ({
  // Narrower than the box by more than its corners, so its sides land on the box's straight top
  // edge; open at the bottom, where that edge closes it.
  tab: {
    marginHorizontal: theme.spacing.lg,
    borderWidth: theme.borderWidth.hairline,
    borderBottomWidth: 0,
    borderColor: theme.border.default,
    borderTopLeftRadius: theme.borderRadius.lg,
    borderTopRightRadius: theme.borderRadius.lg,
    backgroundColor: theme.surface.tray,
    overflow: 'hidden',
  },
  divided: { borderTopWidth: theme.borderWidth.hairline, borderTopColor: theme.border.subtle },
}))
