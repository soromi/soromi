import { pullsNeedingMe } from '@soromi/core'
import { useRouter } from 'expo-router'
import { useCallback, useMemo } from 'react'

//Components
import { ActionRow, Badge } from '@/components'

//Constants
import { SESSIONS } from '../constants/sessions'

//Helpers
import { getReviewsHref } from '../helpers'

//Hooks
import { usePulls } from '@/hooks/use-pulls'

//Type
import type { EarlierProps } from '../types'

/** One of a workspace's actions: its pull requests, with how many want something of the person. */
export const WorkspaceReviews = (props: EarlierProps) => {
  const router = useRouter()
  const workspace = props.workspace
  const list = usePulls(workspace).list
  const count = useMemo(() => pullsNeedingMe(list?.pulls ?? []), [list])

  const handlePress = useCallback(() => router.push(getReviewsHref(workspace)), [router, workspace])

  return (
    <ActionRow
      icon="pull"
      tone="body"
      label={SESSIONS.reviews.label}
      hint={SESSIONS.reviews.hint}
      trailing={count > 0 ? <Badge label={String(count)} tone="action" /> : null}
      chevron
      onPress={handlePress}
    />
  )
}
