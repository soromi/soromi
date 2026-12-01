import { useCallback } from 'react'
import { Alert, View } from 'react-native'

//Components
import { Button, IconButton, Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Constants
import { CHAT } from '../constants/chat'

//Helpers
import { getContextMessage } from '../helpers'

//Services
import { LinkService } from '@/services/link'

//Type
import type { ContextProps } from '../types'

/**
 * The tray's warning once the conversation fills most of the model's context window, with the two
 * ways out: compact it (summarise, to free space) or clear it (start over, after asking). It can be
 * put away; the agent compacts on its own when the window is full.
 */
export const ContextBanner = (props: ContextProps) => {
  const styles = useThemedStyles(makeStyles)
  const session = props.session

  const handleCompact = useCallback(
    () =>
      LinkService.send({ type: 'chat-command', session, command: CHAT.context.commands.compact }),
    [session],
  )

  const handleClear = useCallback(
    () =>
      Alert.alert(CHAT.context.confirm.title, CHAT.context.confirm.message, [
        { text: CHAT.context.confirm.cancel, style: 'cancel' },
        {
          text: CHAT.context.confirm.confirm,
          style: 'destructive',
          onPress: () =>
            LinkService.send({
              type: 'chat-command',
              session,
              command: CHAT.context.commands.clear,
            }),
        },
      ]),
    [session],
  )

  return (
    <View style={styles.root}>
      <View style={styles.head}>
        <View style={styles.dot} />
        <Text variant="bodySm" tone="body" style={styles.message}>
          {getContextMessage(props.percent)}
        </Text>
        <IconButton icon="close" size="sm" label={CHAT.context.dismiss} onPress={props.onDismiss} />
      </View>
      <View style={styles.actions}>
        <Button
          size="sm"
          variant="warn"
          label={CHAT.context.compact}
          disabled={!props.enabled}
          onPress={handleCompact}
        />
        <Button
          size="sm"
          variant="plain"
          label={CHAT.context.clear}
          disabled={!props.enabled}
          onPress={handleClear}
        />
      </View>
    </View>
  )
}

const makeStyles = defineStyles((theme) => ({
  root: {
    gap: theme.spacing.xs,
    paddingLeft: theme.spacing.sm2,
    paddingRight: theme.spacing.xs,
    paddingVertical: theme.spacing.xs,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm2 },
  dot: {
    width: 9,
    height: 9,
    borderRadius: theme.borderRadius.round,
    backgroundColor: theme.surface.warn,
  },
  message: { flex: 1 },
  // Under the message, in line with it rather than with the dot.
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    paddingLeft: 9 + theme.spacing.sm2,
    paddingBottom: theme.spacing.xs,
  },
}))
