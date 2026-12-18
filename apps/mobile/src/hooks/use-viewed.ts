import { viewedStatus } from '@soromi/core'
import { useIsFocused } from 'expo-router'
import { useEffect } from 'react'
import { AppState } from 'react-native'

//State
import { useSeenActions, useSeenSessions } from '@/states/seen/seen.state.hook'

//Type
import type { SessionSummary, Status } from '@soromi/protocol'

/**
 * A session's status as this phone shows it: a turn that ended since the session was last in view
 * here reads as finished, and once seen it is idle again.
 */
export const useViewedStatus = (session: SessionSummary): Status =>
  viewedStatus(session, useSeenSessions()[session.id])

/** Counts a session as seen for as long as its conversation is the screen in front of the person. */
export const useSeeing = (session: SessionSummary | undefined) => {
  const focused = useIsFocused()
  const actions = useSeenActions()
  const id = session?.id
  const updated = session?.updated
  // Another turn of it ending while it is watched is no news either.
  const status = session?.status

  // biome-ignore lint/correctness/useExhaustiveDependencies: a change of status is the signal, not an input.
  useEffect(() => {
    if (!id || !focused) return
    const see = () => {
      if (AppState.currentState === 'active') actions.mark([{ id, updated }])
    }
    see()
    const subscription = AppState.addEventListener('change', see)

    return () => {
      see()
      subscription.remove()
    }
  }, [id, updated, status, focused, actions])
}
