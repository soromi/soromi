import { useFocusEffect } from 'expo-router'
import { useCallback, useEffect, useState } from 'react'

//Constants
import { GIT } from '../constants/git'

//Hooks
import { useRepo } from '@/hooks/use-repo'

//Services
import { LinkService } from '@/services/link'

/**
 * The git status of the repository a workspace's changes are shown for (see `useRepo`).
 *
 * The daemon does not push a status, so it is asked for: each time the list comes into view,
 * whenever the link comes back, when another repository is picked, and by `refresh`. `refreshing`
 * is true from a refresh until the answer (or until it has clearly not come).
 */
export const useGitStatus = (workspace: string) => {
  const repo = useRepo(workspace)
  const [refreshing, setRefreshing] = useState(false)
  const status = repo.status
  const ask = repo.ask

  // Each time the list comes into view: when it is first shown, and on the way back from a diff,
  // by when the agent may have changed more.
  useFocusEffect(ask)

  useEffect(() => LinkService.onOpen(ask), [ask])

  // An answer is a new status object.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the status is the signal, not an input.
  useEffect(() => setRefreshing(false), [status])

  useEffect(() => {
    if (!refreshing) return
    const timer = setTimeout(() => setRefreshing(false), GIT.refreshMs)

    return () => clearTimeout(timer)
  }, [refreshing])

  const refresh = useCallback(() => {
    setRefreshing(true)
    ask()
  }, [ask])

  return {
    // While it is giving way to another, there is nothing of this folder's worth showing.
    status: repo.settling ? undefined : status,
    folder: repo.folder,
    repos: repo.repos,
    refreshing,
    refresh,
    select: repo.select,
  }
}
