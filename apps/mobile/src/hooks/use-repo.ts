import { repoToShow } from '@soromi/core'
import { useCallback, useEffect } from 'react'

//State
import {
  useWorkspaceActions,
  useWorkspaceGitStatus,
  useWorkspaceRepo,
  useWorkspaceRepos,
} from '@/states/workspace/workspace.state.hook'

//Services
import { LinkService } from '@/services/link'

/**
 * Which of a workspace's repositories is shown, in its changes and its code review alike. A
 * workspace can hold several (its root, the folders it is made of, the directories right under the
 * root): the daemon lists them with each git status, `select` shows another, and a root that is no
 * repository gives way to the first of them, which is `settling` until it has. `ask` has the
 * status sent.
 */
export const useRepo = (workspace: string) => {
  const actions = useWorkspaceActions()
  const folder = useWorkspaceRepo(workspace)
  const repos = useWorkspaceRepos(workspace)
  const status = useWorkspaceGitStatus(workspace, folder)

  const ask = useCallback(
    () => LinkService.send({ type: 'git-status', workspace, folder }),
    [workspace, folder],
  )

  // Nothing to show at this folder, and the workspace has repositories elsewhere: show the first.
  const instead = status && repos ? repoToShow(folder, status.isRepo, repos) : null
  useEffect(() => {
    if (instead !== null) actions.selectRepo(workspace, instead)
  }, [instead, actions, workspace])

  const select = useCallback(
    (next: string) => actions.selectRepo(workspace, next),
    [actions, workspace],
  )

  return { folder, repos, status, settling: status === undefined || instead !== null, select, ask }
}
