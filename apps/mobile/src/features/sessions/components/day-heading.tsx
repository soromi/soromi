import { useCallback, useMemo } from 'react'
import { Pressable, View } from 'react-native'

//Components
import { Button, Icon, Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Constants
import { SESSIONS } from '../constants/sessions'

//Type
import type { DayHeadingProps } from '../types'

/**
 * Over a workspace's sessions of today, this week or before: a tap folds them away or shows them,
 * and the idle ones past today's can be closed together.
 */
export const DayHeading = (props: DayHeadingProps) => {
  const styles = useThemedStyles(makeStyles)
  const group = props.group
  const onToggle = props.onToggle
  const onClose = props.onClose

  const handleToggle = useCallback(() => onToggle(group), [onToggle, group])
  const handleClose = useCallback(() => onClose(group), [onClose, group])

  const state = useMemo(() => ({ expanded: group.open }), [group.open])

  return (
    <View style={styles.root}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={state}
        accessibilityHint={group.open ? SESSIONS.group.close : SESSIONS.group.open}
        style={styles.toggle}
        onPress={handleToggle}
      >
        <Icon name={group.open ? 'chevron-down' : 'chevron-right'} size={14} />
        <Text variant="label" tone="muted">
          {group.label}
        </Text>
        <Text variant="caption" tone="muted">
          {group.sessions.length}
        </Text>
      </Pressable>
      {group.closable.length > 0 && (
        <Button size="sm" variant="plain" label={SESSIONS.days.closeAll} onPress={handleClose} />
      )}
    </View>
  )
}

const makeStyles = defineStyles((theme) => ({
  root: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: theme.control.md,
    paddingLeft: theme.spacing.md,
    paddingRight: theme.spacing.md,
    paddingTop: theme.spacing.sm,
  },
  toggle: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    minHeight: theme.control.sm,
  },
}))
