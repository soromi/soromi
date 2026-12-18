import { useCallback, useMemo } from 'react'
import { Pressable, View } from 'react-native'

//Components
import { Icon, Text } from '@/components'

//Config
import { defineStyles, useTheme, useThemedStyles } from '@/config/theme'

//Constants
import { REVIEW } from '../constants/review'

//Type
import type { PullHeadingProps } from '../types'

/** Over a group of pull requests: what they want, and how many do. A tap folds them away. */
export const PullHeading = (props: PullHeadingProps) => {
  const theme = useTheme()
  const styles = useThemedStyles(makeStyles)
  const section = props.section
  const onToggle = props.onToggle

  const handlePress = useCallback(() => onToggle(section), [onToggle, section])
  const state = useMemo(() => ({ expanded: section.open }), [section.open])
  const square = useMemo(
    () => [styles.square, { backgroundColor: theme.text[REVIEW.groups[section.id]] }],
    [styles, theme, section.id],
  )

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={state}
      accessibilityHint={section.open ? REVIEW.fold : REVIEW.open}
      style={styles.root}
      onPress={handlePress}
    >
      <Icon name={section.open ? 'chevron-down' : 'chevron-right'} size={14} />
      <View style={square} />
      <Text variant="bodySmSemiBold" tone="body">
        {section.label}
      </Text>
      <Text variant="caption" tone="muted">
        {section.pulls.length}
      </Text>
    </Pressable>
  )
}

const makeStyles = defineStyles((theme) => ({
  root: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    minHeight: theme.control.md,
    paddingHorizontal: theme.spacing.md,
    paddingTop: theme.spacing.sm,
  },
  square: { width: 8, height: 8, borderRadius: 2 },
}))
