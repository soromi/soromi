import { githubMarkdown } from '@soromi/core'
import { useCallback, useMemo } from 'react'
import { ScrollView, View } from 'react-native'

//Components
import { Markdown, Text } from '@/components'

//Config
import { layout } from '@/config/layout'
import { defineStyles, useThemedStyles } from '@/config/theme'

//Components
import { PullComment } from './comment'
import { PullTop } from './top'

//Constants
import { REVIEW } from '../constants/review'

//Helpers
import { toRemarks } from '../helpers'

//Hooks
import { useClock } from '@/hooks/use-clock'
import { usePull } from '../hooks/use-pull'
import { useReview } from '../hooks/use-review'

//Type
import type { PullDetailProps } from '../types'

/** One pull request in full: what it is and how it stands, its description and its remarks. */
export const PullDetail = (props: PullDetailProps) => {
  const styles = useThemedStyles(makeStyles)
  const now = useClock()
  const pull = usePull(props.workspace, props.folder, props.number)
  const review = useReview(props.workspace)
  const summary = pull.summary
  const detail = pull.detail
  const repo = pull.repo

  const remarks = useMemo(() => toRemarks(detail?.comments ?? []), [detail])

  const handleReview = useCallback(() => {
    if (repo && summary) review(repo, summary)
  }, [review, repo, summary])

  if (!summary) {
    return (
      <Text variant="bodySm" tone="muted" style={styles.message}>
        {pull.error ?? REVIEW.loading}
      </Text>
    )
  }

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <PullTop pull={summary} ready={repo !== undefined} onReview={handleReview} />
      <View style={styles.part}>
        <Text variant="label" tone="muted">
          {REVIEW.detail.description}
        </Text>
        {detail && detail.body.trim() !== '' ? (
          <Markdown text={githubMarkdown(detail.body)} />
        ) : (
          <Text variant="bodySm" tone="muted">
            {detail ? REVIEW.detail.noDescription : (pull.error ?? REVIEW.loading)}
          </Text>
        )}
      </View>
      {detail && (
        <View style={styles.part}>
          <Text variant="label" tone="muted">
            {REVIEW.detail.comments(remarks.length)}
          </Text>
          {remarks.length === 0 && (
            <Text variant="bodySm" tone="muted">
              {REVIEW.detail.noComments}
            </Text>
          )}
          {remarks.map((remark) => (
            <PullComment key={remark.key} comment={remark.comment} now={now} />
          ))}
        </View>
      )}
    </ScrollView>
  )
}

const makeStyles = defineStyles((theme) => ({
  // Read in a column: on a wide screen it stops growing and sits in the middle.
  content: {
    width: '100%',
    maxWidth: layout.column,
    alignSelf: 'center',
    padding: theme.spacing.md,
    paddingBottom: theme.spacing.xl,
  },
  part: {
    gap: theme.spacing.sm2,
    marginTop: theme.spacing.lg,
    paddingTop: theme.spacing.md,
    borderTopWidth: theme.borderWidth.hairline,
    borderTopColor: theme.border.default,
  },
  message: { padding: theme.spacing.xl, textAlign: 'center' },
}))
