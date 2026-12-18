import { reviewPrompt, sessionAgentFor } from '@soromi/core'
import { useCallback, useEffect, useRef } from 'react'

//Hooks
import { useOpenSession } from '@/hooks/use-open-session'
import { useOpened } from '@/hooks/use-opened'

//Services
import { LinkService } from '@/services/link'

//State
import { useChatActions } from '@/states/chat/chat.state.hook'
import {
  useDaemonAccounts,
  useDaemonReviewTemplate,
  useDaemonWorkspace,
} from '@/states/daemon/daemon.state.hook'

//Type
import type { PullRequestSummary } from '@soromi/protocol'

/**
 * Hands a pull request to an agent to review: opens a chat in the workspace with the request
 * written in its message box, as the person worded it in the computer's settings. It is not sent:
 * the person reads it, changes it if they like, and sends it.
 */
export const useReview = (workspace: string) => {
  const summary = useDaemonWorkspace(workspace)
  const profiles = useDaemonAccounts()
  const template = useDaemonReviewTemplate()
  const chat = useChatActions()
  const open = useOpenSession()

  useEffect(() => {
    if (template === undefined) LinkService.send({ type: 'get-review-template' })
  }, [template])

  // What goes in the box of the chat being opened.
  const text = useRef('')
  const start = useCallback(
    (session: string) => {
      chat.setDraft(session, text.current)
      open(session)
    },
    [chat, open],
  )
  const ask = useOpened(workspace, start)

  return useCallback(
    (repo: string, pull: PullRequestSummary) => {
      const { agent, account } = sessionAgentFor(summary?.accounts ?? [], profiles)
      text.current = reviewPrompt(repo, pull, template)
      ask({ type: 'open-session', workspace, agent, account, mode: 'chat' })
    },
    [summary, profiles, template, workspace, ask],
  )
}
