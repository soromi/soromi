import { CALM_FIELD } from '@soromi/core'
import { useIsFocused } from 'expo-router'
import { useCallback } from 'react'
import { View } from 'react-native'

//Components
import { Button, DotField, Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Constants
import { REVIEW } from '../constants/review'

//Type
import type { PullEmptyProps } from '../types'

/**
 * In place of the pull requests: none wants anything, said over a soft blob of dots in the
 * workspace's colour; or none is what was searched for, with the one it numbers to open.
 */
export const PullEmpty = (props: PullEmptyProps) => {
  const styles = useThemedStyles(makeStyles)
  const focused = useIsFocused()
  const asked = props.asked
  const onOpen = props.onOpen

  const handleOpen = useCallback(() => {
    if (asked !== null) onOpen(asked)
  }, [asked, onOpen])

  if (!props.caughtUp) {
    return (
      <View style={styles.root}>
        <Text variant="bodySm" tone="muted" style={styles.text}>
          {REVIEW.empty.none(props.query.trim())}
        </Text>
        {asked !== null && (
          <Button
            size="sm"
            variant="secondary"
            label={REVIEW.empty.open(asked)}
            onPress={handleOpen}
          />
        )}
      </View>
    )
  }

  return (
    <View style={styles.root}>
      <View style={styles.field}>
        <DotField color={props.color} preset={CALM_FIELD} active={focused} />
      </View>
      <Text variant="title">{REVIEW.empty.title}</Text>
      <Text variant="bodySm" tone="muted" style={styles.text}>
        {REVIEW.empty.hint(props.repo)}
      </Text>
    </View>
  )
}

const makeStyles = defineStyles((theme) => ({
  root: { alignItems: 'center', gap: theme.spacing.sm, padding: theme.spacing.xl },
  field: { ...REVIEW.empty.field, maxWidth: '100%' },
  text: { textAlign: 'center' },
}))
