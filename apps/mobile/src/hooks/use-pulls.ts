import { useCallback, useEffect, useState } from 'react'

//Hooks
import { useRepo } from './use-repo'

//Services
import { LinkService } from '@/services/link'

//State
import { useWorkspacePulls } from '@/states/workspace/workspace.state.hook'

/** How long a refresh may show as running without an answer, in milliseconds. */
const REFRESH_MS = 15_000

/**
 * The pull requests that concern the person in the repository a workspace shows (see `useRepo`),
 * asked of GitHub's own tool on the computer, which answers from memory within a minute. Asked
 * for while they are shown and when the link comes back; `refresh` has GitHub asked again.
 */
export const usePulls = (workspace: string) => {
  const repo = useRepo(workspace)
  const folder = repo.folder
  const list = useWorkspacePulls(workspace, folder)
  const [refreshing, setRefreshing] = useState(false)
  const known = repo.repos !== undefined
  const settling = repo.settling
  const askRepos = repo.ask

  // Which repositories there are comes with a git status, so that is asked for first.
  useEffect(() => {
    if (!workspace || known) return
    askRepos()

    return LinkService.onOpen(askRepos)
  }, [workspace, known, askRepos])

  const ask = useCallback(
    (fresh: boolean) => LinkService.send({ type: 'pull-requests', workspace, folder, fresh }),
    [workspace, folder],
  )

  useEffect(() => {
    if (!workspace || settling) return
    const read = () => ask(false)
    read()

    return LinkService.onOpen(read)
  }, [workspace, settling, ask])

  // An answer is a new list.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the list is the signal, not an input.
  useEffect(() => setRefreshing(false), [list])

  useEffect(() => {
    if (!refreshing) return
    const timer = setTimeout(() => setRefreshing(false), REFRESH_MS)

    return () => clearTimeout(timer)
  }, [refreshing])

  const refresh = useCallback(() => {
    setRefreshing(true)
    ask(true)
  }, [ask])

  return { list, folder, repos: repo.repos, select: repo.select, refreshing, refresh }
}
