import { useCallback } from 'react'
import { Pressable, View } from 'react-native'

//Components
import { StatusDot, Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Components
import { WorkspaceChip } from './chip'

//Helpers
import { getSessionLine } from '../helpers'

//Hooks
import { useViewedStatus } from '@/hooks/use-viewed'
import { useSessionItem } from '../hooks/use-session-item'

//Type
import type { PressableStateCallbackType } from 'react-native'
import type { FoundRowProps } from '../types'

/** One session that was found: its status and name, and the workspace it is in. */
export const FoundRow = (props: FoundRowProps) => {
  const styles = useThemedStyles(makeStyles)
  const session = props.found.session
  const status = useViewedStatus(session)
  const item = useSessionItem(session, props.peers, props.onMenu)

  const getStyle = useCallback(
    (state: PressableStateCallbackType) => [styles.row, state.pressed && styles.pressed],
    [styles],
  )

  return (
    <Pressable
      accessibilityRole="button"
      style={getStyle}
      onPress={item.handleOpen}
      onLongPress={item.handleLongPress}
    >
      <StatusDot status={status} />
      <View style={styles.text}>
        <Text variant="title" numberOfLines={1}>
          {item.name}
        </Text>
        <Text variant="bodySm" tone="muted" numberOfLines={1}>
          {getSessionLine(session, status, props.now)}
        </Text>
      </View>
      <WorkspaceChip name={props.found.workspace} color={props.color} />
    </Pressable>
  )
}

const makeStyles = defineStyles((theme) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm2,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm2,
  },
  pressed: { backgroundColor: theme.surface.raised },
  text: { flex: 1, gap: theme.spacing.xxs },
}))
