import { pullStatus } from '@soromi/core'
import { useCallback } from 'react'
import { Linking, View } from 'react-native'

//Components
import { Badge, Button, Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Constants
import { REVIEW } from '../constants/review'

//Type
import type { PullTopProps } from '../types'

/** A pull request's title, where it goes, how it stands, and what can be done with it. */
export const PullTop = (props: PullTopProps) => {
  const styles = useThemedStyles(makeStyles)
  const pull = props.pull
  const url = pull.url
  const status = pullStatus(pull)

  const handleGithub = useCallback(() => void Linking.openURL(url), [url])

  return (
    <View style={styles.root}>
      <Text variant="heading2">{pull.title}</Text>
      <Text variant="bodySm" tone="muted">
        {`${REVIEW.detail.wants(pull.author)} `}
        <Text variant="mono" tone="body">
          {pull.base}
        </Text>
        {REVIEW.arrow}
        <Text variant="mono" tone="body">
          {pull.head}
        </Text>
      </Text>
      <View style={styles.badges}>
        <Badge label={status.label} tone={REVIEW.tones[status.tone]} />
        <Badge label={`+${pull.additions}`} tone="action" />
        <Badge label={`−${pull.deletions}`} tone="danger" />
        <Badge label={REVIEW.detail.files(pull.changedFiles)} />
        {pull.ticket && <Badge label={pull.ticket} />}
      </View>
      <View style={styles.actions}>
        <Button
          label={REVIEW.detail.review}
          disabled={!props.ready}
          style={styles.review}
          onPress={props.onReview}
        />
        <Button variant="plain" label={REVIEW.detail.github} onPress={handleGithub} />
      </View>
    </View>
  )
}

const makeStyles = defineStyles((theme) => ({
  root: { gap: theme.spacing.sm2 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  review: { flexGrow: 1 },
}))
