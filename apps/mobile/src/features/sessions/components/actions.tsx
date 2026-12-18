//Components
import { Card } from '@/components'

//Components
import { EarlierConversations } from './earlier'
import { NewSession } from './new-session'
import { WorkspaceReviews } from './reviews'
import { WorkspaceUsage } from './usage'

//Type
import type { ActionsProps } from '../types'

/**
 * At the top of a workspace's screen, together on one card: start a session, carry on an earlier
 * one, its pull requests, and how much of their plans the accounts it runs under have used.
 */
export const WorkspaceActions = (props: ActionsProps) => {
  const name = props.workspace.name

  return (
    <Card>
      <NewSession workspace={props.workspace} />
      <EarlierConversations workspace={name} />
      <WorkspaceReviews workspace={name} />
      <WorkspaceUsage workspace={props.workspace} />
    </Card>
  )
}
