//Packages
import { sessionAgentFor, useClientStore, useTransport, workspaceColor } from '@soromi/client'
import { CALM_FIELD, DotField } from '@soromi/ui'

//Store
import { useAppStore } from '@/stores/app-store'

//Types
import type { WorkspaceInfo } from '@soromi/client'

const OUTLINED =
  'inline-flex cursor-pointer appearance-none items-center gap-[7px] rounded-[9px] border border-[var(--soromi-border)] bg-transparent px-3.5 py-2 text-[13px] text-[var(--soromi-text)] transition-colors hover:border-[var(--soromi-border-strong)]'
const QUIET =
  'inline-flex cursor-pointer appearance-none items-center rounded-[9px] border-none bg-transparent px-3 py-2 text-[13px] text-[var(--soromi-text-faint)] transition-colors hover:text-[var(--soromi-text)]'

/**
 * The main area while a workspace has no session open: a soft blob of dots in the workspace's
 * color, a word on where things stand, and the two ways on: a new session (a chat, under the
 * workspace's first agent, as the sidebar's row starts) or an earlier conversation carried on.
 */
export function NoSession({ workspace }: { workspace: WorkspaceInfo }) {
  const transport = useTransport()
  const openConversations = useAppStore((s) => s.openConversations)
  const count = workspace.sessions.length

  const start = () => {
    const accounts = useClientStore.getState().accounts
    const { agent, account } = sessionAgentFor(workspace.accounts, accounts, undefined)
    transport.send({
      type: 'open-session',
      workspace: workspace.name,
      agent,
      account,
      mode: 'chat',
    })
  }

  return (
    <div className="absolute inset-0 flex items-center justify-center">
      <div className="relative flex max-w-[420px] flex-col items-center gap-1.5 px-6 text-center">
        <div aria-hidden="true" className="relative mx-auto h-[110px] w-[280px]">
          <DotField color={workspaceColor(workspace.name, workspace.color)} {...CALM_FIELD} />
        </div>
        <h2 className="m-0 mt-1.5 font-medium text-[15px] text-[var(--soromi-text)]">
          {count === 0 ? 'Nothing here yet' : 'No session open'}
        </h2>
        <p className="m-0 text-[13px] text-[var(--soromi-text-faint)] leading-[1.5]">
          {count === 0
            ? `Start a session in ${workspace.name} to get going.`
            : `Pick one of its ${count} ${count === 1 ? 'session' : 'sessions'} in the sidebar, or start another.`}
        </p>
        <div className="mt-3 flex items-center gap-1.5">
          <button type="button" className={OUTLINED} onClick={start}>
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
            New session
          </button>
          <button type="button" className={QUIET} onClick={() => openConversations(workspace.name)}>
            Earlier conversations
          </button>
        </div>
      </div>
    </div>
  )
}
