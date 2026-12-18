import { githubMarkdown, sessionAge } from '@soromi/core'
import { View } from 'react-native'

//Components
import { Badge, Markdown, Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Constants
import { REVIEW } from '../constants/review'

//Type
import type { CommentProps } from '../types'

/** One remark on a pull request: who made it and when, a review's verdict, the file it is on. */
export const PullComment = (props: CommentProps) => {
  const styles = useThemedStyles(makeStyles)
  const comment = props.comment
  const verdict = comment.kind === 'comment' ? null : REVIEW.verdicts[comment.kind]

  return (
    <View style={styles.root}>
      <View style={styles.line}>
        <Text variant="bodySmSemiBold" numberOfLines={1} style={styles.author}>
          {comment.author}
        </Text>
        {verdict && <Badge label={verdict.label} tone={verdict.tone} />}
        <View style={styles.spacer} />
        <Text variant="caption" tone="muted">
          {sessionAge(comment.createdAt, props.now)}
        </Text>
      </View>
      {comment.path && (
        <Text variant="mono" tone="muted">
          {comment.path}
        </Text>
      )}
      {comment.body.trim() !== '' && <Markdown text={githubMarkdown(comment.body)} />}
    </View>
  )
}

const makeStyles = defineStyles((theme) => ({
  root: {
    gap: theme.spacing.sm,
    padding: theme.spacing.sm2,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.surface.raised,
  },
  line: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm },
  author: { flexShrink: 1 },
  spacer: { flex: 1 },
}))
