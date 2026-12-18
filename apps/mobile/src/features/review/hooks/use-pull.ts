import { useEffect } from 'react'

//Services
import { LinkService } from '@/services/link'

//State
import { useWorkspacePull, useWorkspacePulls } from '@/states/workspace/workspace.state.hook'

/**
 * One pull request in full, asked for when its screen opens, listed or not, and again when the
 * link comes back. Until it arrives there is what the list said of it.
 */
export const usePull = (workspace: string, folder: string, number: number) => {
  const state = useWorkspacePull(workspace, folder, number)
  const list = useWorkspacePulls(workspace, folder)

  useEffect(() => {
    const ask = () => LinkService.send({ type: 'pull-request', workspace, folder, number })
    ask()

    return LinkService.onOpen(ask)
  }, [workspace, folder, number])

  return {
    detail: state?.detail,
    error: state?.error,
    repo: list?.repo,
    summary: state?.detail?.summary ?? list?.pulls.find((pull) => pull.number === number),
  }
}
