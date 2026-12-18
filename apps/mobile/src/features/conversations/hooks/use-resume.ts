import { openTabOf } from '@soromi/core'
import { useCallback } from 'react'

//Constants
import { CONVERSATIONS } from '../constants/conversations'

//Hooks
import { useOpened } from '@/hooks/use-opened'

//Type
import type { PastConversation } from '@soromi/protocol'

/**
 * Carries an earlier conversation on: in the session that already shows it, or in one the
 * computer opens for it, with its history. `onOpened` is told which, once there is one to go to.
 */
export const useResume = (workspace: string, onOpened: (session: string) => void) => {
  const ask = useOpened(workspace, onOpened)

  return useCallback(
    (conversation: PastConversation) => {
      const tab = openTabOf(conversation)
      if (tab) {
        onOpened(tab)
        return
      }
      ask({
        type: 'resume-conversation',
        workspace,
        conversation: conversation.id,
        agent: conversation.agent,
        account: conversation.account,
        mode: CONVERSATIONS.mode,
      })
    },
    [workspace, onOpened, ask],
  )
}
