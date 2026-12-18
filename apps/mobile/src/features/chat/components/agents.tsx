import { useCallback, useState } from 'react'
import { View } from 'react-native'

//Components
import { Button, StatusDot, Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Components
import { AgentLine } from './agent-line'

//Constants
import { CHAT } from '../constants/chat'

//Helpers
import { animateFold } from '@/hooks/fold'
import { getAgentsLabel } from '../helpers'

//Hooks
import { useNow } from '../hooks/use-now'

//Services
import { LinkService } from '@/services/link'

//Type
import type { AgentsProps } from '../types'

/**
 * The tray's part while the agent has others working in the background: how many, a list of
 * them with how long each has run, and the way to stop the work. They often outlast the turn that
 * started them, so this stays up while the main agent says it is waiting.
 */
export const Agents = (props: AgentsProps) => {
  const styles = useThemedStyles(makeStyles)
  const [open, setOpen] = useState(false)
  const session = props.session
  const agents = props.agents
  const count = agents?.length ?? 0
  const now = useNow(count > 0)

  const handleToggle = useCallback(() => {
    animateFold()
    setOpen((value) => !value)
  }, [])

  const handleStop = useCallback(
    () => LinkService.send({ type: 'chat-interrupt', session }),
    [session],
  )

  if (!agents || count === 0) return null

  return (
    <View>
      <View style={styles.bar}>
        <StatusDot status="thinking" />
        <Text variant="bodySmSemiBold" numberOfLines={1} style={styles.label}>
          {getAgentsLabel(count)}
        </Text>
        <Button
          size="sm"
          variant="plain"
          label={open ? CHAT.agents.hide : CHAT.agents.show}
          onPress={handleToggle}
        />
        <Button
          size="sm"
          variant="secondary"
          label={CHAT.agents.stop}
          disabled={!props.enabled}
          onPress={handleStop}
        />
      </View>
      {open && (
        <View style={styles.list}>
          {agents.map((agent, index) => (
            <AgentLine key={agent.id ?? `at-${index}`} session={session} agent={agent} now={now} />
          ))}
        </View>
      )}
    </View>
  )
}

const makeStyles = defineStyles((theme) => ({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm2,
    paddingLeft: theme.spacing.sm2,
    paddingRight: theme.spacing.xs,
    paddingVertical: theme.spacing.xs,
  },
  label: { flex: 1 },
  list: {
    paddingHorizontal: theme.spacing.sm2,
    borderTopWidth: theme.borderWidth.hairline,
    borderTopColor: theme.border.subtle,
  },
}))
