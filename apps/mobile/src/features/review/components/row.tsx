import { pullStatus, sessionAge } from '@soromi/core'
import { useCallback } from 'react'
import { Pressable, View } from 'react-native'

//Components
import { Icon, Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Constants
import { REVIEW } from '../constants/review'

//Helpers
import { getPullName, getTicket } from '../helpers'

//Type
import type { PressableStateCallbackType } from 'react-native'
import type { PullRowProps } from '../types'

/** One pull request: its title and number, how it stands, where it goes, its size and its age. */
export const PullRow = (props: PullRowProps) => {
  const styles = useThemedStyles(makeStyles)
  const pull = props.pull
  const onOpen = props.onOpen
  const number = pull.number
  const status = pullStatus(pull)

  const handlePress = useCallback(() => onOpen(number), [onOpen, number])

  const getStyle = useCallback(
    (state: PressableStateCallbackType) => [styles.row, state.pressed && styles.pressed],
    [styles],
  )

  return (
    <Pressable accessibilityRole="button" style={getStyle} onPress={handlePress}>
      <View style={styles.icon}>
        <Icon name="pull" size={15} tone={REVIEW.tones[status.tone]} />
      </View>
      <View style={styles.text}>
        <Text variant="body" numberOfLines={2}>
          {pull.title}
        </Text>
        <Text variant="caption" tone="muted" numberOfLines={1}>
          {`${getPullName(props.repo, number)}${REVIEW.separator}`}
          <Text variant="caption" tone={REVIEW.tones[status.tone]}>
            {status.label}
          </Text>
          {getTicket(pull)}
        </Text>
        <Text variant="caption" tone="muted" numberOfLines={1}>
          {`${pull.base}${REVIEW.arrow}${pull.head}`}
        </Text>
      </View>
      <View style={styles.end}>
        <Text variant="caption" tone="muted">
          {sessionAge(pull.updatedAt, props.now)}
        </Text>
        <Text variant="caption" tone="muted">
          <Text variant="caption" tone="action">
            {`+${pull.additions}`}
          </Text>
          <Text variant="caption" tone="danger">
            {` −${pull.deletions}`}
          </Text>
        </Text>
      </View>
    </Pressable>
  )
}

const makeStyles = defineStyles((theme) => ({
  row: {
    flexDirection: 'row',
    gap: theme.spacing.sm2,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm2,
  },
  pressed: { backgroundColor: theme.surface.raised },
  icon: { paddingTop: theme.spacing.xs },
  text: { flex: 1, gap: theme.spacing.xxs },
  end: { alignItems: 'flex-end', gap: theme.spacing.xxs },
}))
