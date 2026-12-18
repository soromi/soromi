import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

//Packages
import { WORKING_FIELD } from '@soromi/core'

//Components
import type { AgentOption } from '@soromi/core'
import { AgentsPanel } from './agents-panel'
import { Approval } from './approval'
import { ChatRow } from './chat-row'
import { Composer } from './composer'
import { DotField } from './dot-field'
import { ComposerTray } from './composer-tray'
import { ContextBanner } from './context-banner'
import { QueuePanel } from './queue-panel'
import { StreamingTail } from './streaming-tail'
import { WorkingIndicator } from './working-indicator'

//Logic
import { buildRows } from './rows'

// An in-flight `/compact` or `/clear`, per session (keyed by the session id). Kept outside React so
// it survives a chat switch, which unmounts the pane: coming back to a still-compacting chat shows
// the spinner again, not the fresh "compact now" banner. Cleared once the turn settles.
const pendingCommands = new Map<string, '/compact' | '/clear'>()

//Types
import type {
  ChatEvent,
  ChatFile,
  PermissionMode,
  QueuedTurn,
  SlashCommand,
  SubAgent,
  ToolApproval,
} from '@soromi/protocol'

export interface ChatViewProps {
  /** The parsed transcript / stream events, newest last. */
  events: ChatEvent[]
  /** The assistant reply streaming in right now (cumulative text). Rendered as a live message at the
   * tail until the complete message lands in `events`. Empty/undefined means nothing is mid-stream. */
  streaming?: string
  /** The live reply drawn by the app instead, in place of `streaming`: a node that follows the
   * stream on its own, so each piece that arrives draws it and nothing else of the view. */
  tail?: ReactNode
  /** The agent is mid-turn: shows a live working indicator (Claude's print mode rarely emits reasoning
   * text, so the turn's *state* is what tells the user it's alive). */
  working?: boolean
  /** Unix-ms timestamp the current turn started, so the working clock counts from the real start
   * (not this component's mount). Absent falls back to mount time. */
  workingSince?: number | null
  /** Disables the composer (e.g. this viewport doesn't hold control). */
  disabled?: boolean
  /** Composer placeholder. */
  placeholder?: string
  /** Shown centered when there are no events yet. Omit to render nothing. */
  emptyLabel?: string
  /** A color (`#rrggbb`) for the field of dots behind the empty state: the workspace's. Omit for
   * a plain one. */
  emptyAccent?: string
  /** Sends a follow-up (with any pasted/attached files). The app decides the transport (terminal
   * input vs. a chat turn). */
  onSend: (text: string, files?: ChatFile[]) => void
  /** Queues a follow-up typed while the agent works, for when its turn ends. Absent: one is sent at
   * once, which steers the turn (a terminal session's input). */
  onQueue?: (text: string, files?: ChatFile[]) => void
  /** The messages queued so far, oldest first, and whether a stop is holding them. */
  queued?: QueuedTurn[]
  queuePaused?: boolean
  /** Takes a queued message out: `send` sends it now, otherwise it is dropped. */
  onUnqueue?: (id: string, send: boolean) => void
  /** Changes what a queued message says, keeping its place and its files. */
  onEditQueued?: (id: string, text: string) => void
  /** All of a queued message whose summary shows only its start. */
  loadQueuedText?: (id: string) => Promise<string>
  /** Interrupts the running turn (the composer's stop button, shown while `working`). */
  onStop?: () => void
  /** Sub-agents the agent is running this turn (`Task` calls); shown as a panel over the composer. */
  subagents?: SubAgent[]
  /** Opens a sub-agent's own log (its prompt, tools and replies). Absent: the rows are not links. */
  onOpenAgent?: (agent: SubAgent) => void
  /** The provider's slash commands ("actions"), for the composer's `/` menu. Empty/absent hides it. */
  commands?: SlashCommand[]
  /** Tool calls awaiting the user's allow/deny (headless chat permission prompts). */
  approvals?: ToolApproval[]
  /** Answers an approval by its id. */
  onApproval?: (id: string, allow: boolean, values?: Record<string, string>) => void
  /** The session's current permission mode, for the composer dropdown. */
  permissionMode?: PermissionMode
  /** Changes the permission mode. */
  onPermissionMode?: (mode: PermissionMode) => void
  /** The chat's model + reasoning effort, for the composer's model dropdown. */
  model?: string | null
  effort?: string | null
  /** Changes the model / effort. Absent hides the model dropdown. */
  onModel?: (model: string | null, effort: string | null) => void
  /** The account this session runs under (e.g. "bookr"), shown in the composer so it's clear which
   * provider login is active. `accountIcon` is the app-rendered provider glyph. */
  account?: string
  accountIcon?: ReactNode
  /** The session's agent (provider key) and the agents it can switch to, for the composer's agent
   * badge. With `onAgent` + more than one option the badge becomes a switcher. */
  agent?: string
  agentOptions?: AgentOption[]
  onAgent?: (agent: string, account?: string) => void
  /** Hands the conversation over to another of the workspace's accounts for the same agent. */
  onHandOver?: (account: string, keep: boolean) => void
  /** The model the account starts sessions with: `null` for the agent's built-in one, absent
   * while unknown. Names what "Default" runs. */
  savedModel?: string | null
  /** Context-window usage: current tokens and the model's limit, for the "context filling up" banner. */
  contextTokens?: number | null
  contextLimit?: number
  /** Runs a bare slash command in the session (`/compact`, `/clear`) — the context banner's actions. */
  onCommand?: (command: string) => void
  /** Keys the composer's unsent-text draft (the session id), so it survives switching chats. */
  draftKey?: string
  /** Earlier messages exist on the daemon beyond what's loaded (shows the "Load earlier" button). */
  canLoadEarlier?: boolean
  /** Requests the previous page of messages from the daemon (prepended to `events`). */
  onLoadEarlier?: () => void
}

/**
 * Presentational chat conversation + composer. It renders an agent's transcript as reflowing
 * markdown, reasoning blocks, and tool cards (pairing each tool with its result), a live working
 * indicator while a turn runs, and a composer whose send action is injected via `onSend` — terminal
 * input for a PTY session, a chat turn for a headless one. All store/transport wiring stays in the
 * app's container. The rows, streaming tail, working indicator, and composer are their own
 * components/hooks (`./rows`, `./chat-row`, `./streaming-tail`, `./working-indicator`,
 * `./composer`); this file owns only the layout and scroll-follow behavior.
 */
export function ChatView({
  events,
  streaming,
  tail,
  working = false,
  workingSince,
  disabled = false,
  placeholder = 'Reply to the agent…',
  emptyLabel,
  emptyAccent,
  onSend,
  onQueue,
  queued,
  queuePaused = false,
  onUnqueue,
  onEditQueued,
  loadQueuedText,
  onStop,
  subagents,
  onOpenAgent,
  commands,
  approvals,
  onApproval,
  permissionMode = 'default',
  onPermissionMode,
  model,
  effort,
  onModel,
  account,
  accountIcon,
  agent,
  agentOptions,
  onAgent,
  onHandOver,
  savedModel,
  contextTokens,
  contextLimit = 200_000,
  onCommand,
  draftKey,
  canLoadEarlier = false,
  onLoadEarlier,
}: ChatViewProps) {
  const rows = useMemo(() => buildRows(events), [events])
  const scrollRef = useRef<HTMLDivElement>(null)

  // A context command (`/compact` / `/clear`) in flight: disables the banner actions + the composer
  // and shows a spinner until the turn settles, so it can't be double-triggered (compaction is slow).
  // Seeded from (and mirrored to) `pendingCommands` so it survives switching chats mid-compaction.
  const [commandPending, setCommandPendingState] = useState<'/compact' | '/clear' | null>(() =>
    draftKey ? (pendingCommands.get(draftKey) ?? null) : null,
  )
  const setCommandPending = useCallback(
    (value: '/compact' | '/clear' | null) => {
      setCommandPendingState(value)
      if (!draftKey) return
      if (value) pendingCommands.set(draftKey, value)
      else pendingCommands.delete(draftKey)
    },
    [draftKey],
  )
  useEffect(() => {
    if (!working) setCommandPending(null)
  }, [working, setCommandPending])
  const runCommand = onCommand
    ? (command: '/compact' | '/clear') => {
        setCommandPending(command)
        onCommand(command)
      }
    : undefined
  // The streaming reply (paced by a ~40×/sec timer) and the working clock (1×/sec) live in their own
  // isolated children — `StreamingTail` and `WorkingIndicator` — so their frequent ticks re-render
  // just those nodes, not this whole view and every committed row. The text itself still arrives as
  // a prop unless the app passes `tail`, a node that reads the stream where it is drawn.

  // "Load earlier" prepends a page from the daemon. Anchor by distance-from-bottom so the view holds
  // its place when older messages land above (`null` = no pending load).
  const pendingAnchor = useRef<number | null>(null)
  const requestEarlier = () => {
    const node = scrollRef.current
    pendingAnchor.current = node ? node.scrollHeight - node.scrollTop : null
    onLoadEarlier?.()
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when a prepend grows the list.
  useLayoutEffect(() => {
    if (pendingAnchor.current == null) return
    const node = scrollRef.current
    if (node) node.scrollTop = node.scrollHeight - pendingAnchor.current
    pendingAnchor.current = null
  }, [rows.length])

  // Stick to the bottom as the conversation grows. A ResizeObserver on the content catches *any*
  // height change — new blocks, streaming text, Shiki filling in async — not just row-count changes,
  // which is why the follow used to stall. `stick` tracks whether we should keep following: the user
  // detaches by scrolling up and re-attaches by scrolling back near the bottom. Our own scrolls are
  // marked `programmatic` so the smooth animation's own scroll events don't get read as "user
  // scrolled away". The first fit is instant (land on the newest message); the rest smooth-follow.
  const contentRef = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  const programmatic = useRef(false)
  // When this pane mounted. Opening a chat (or switching back to one) lays the transcript out in
  // several steps as markdown and Shiki highlighting fill in async; we jump to the bottom instantly
  // during this settling window so a freshly opened chat lands on the latest message with no visible
  // scroll animation. After it, only genuinely new content smooth-scrolls.
  const mountedAt = useRef(Date.now())
  const SETTLE_MS = 1000

  const scrollToBottom = (behavior: ScrollBehavior) => {
    const node = scrollRef.current
    if (!node) return
    programmatic.current = true
    node.scrollTo({ top: node.scrollHeight, behavior })
  }

  const onScroll = () => {
    const node = scrollRef.current
    if (!node) return
    const distance = node.scrollHeight - node.scrollTop - node.clientHeight
    if (programmatic.current) {
      // Ignore our own scroll until it reaches the bottom, so it can't detach mid-animation.
      if (distance < 4) programmatic.current = false
      return
    }
    stick.current = distance < 60
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: mount-only — the observer reads live refs, not props/state.
  useEffect(() => {
    const content = contentRef.current
    if (!content) return
    const observer = new ResizeObserver(() => {
      if (pendingAnchor.current != null || !stick.current) return
      const settling = Date.now() - mountedAt.current < SETTLE_MS
      scrollToBottom(settling ? 'auto' : 'smooth')
    })
    observer.observe(content)
    return () => observer.disconnect()
  }, [])

  return (
    // Esc interrupts a running turn (like Claude Code's terminal) — cancel and move on. The slash
    // menu consumes Esc first (to dismiss), so it only interrupts when the menu is closed.
    // biome-ignore lint/a11y/noStaticElementInteractions: keyboard shortcut scoped to the chat.
    <div
      className="absolute inset-0 flex flex-col bg-[var(--soromi-bg-terminal)] text-[var(--soromi-text)] antialiased"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && working && onStop) {
          event.preventDefault()
          onStop()
        }
      }}
    >
      {/* Behind the scroll area (which is positioned, so it paints over this) while nothing has
          been said: a field of dots in the workspace's color, as a new chat's welcome. */}
      {rows.length === 0 && !working && emptyLabel && emptyAccent && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          <DotField color={emptyAccent} />
        </div>
      )}
      <div
        ref={scrollRef}
        onScroll={onScroll}
        className="relative flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden [-webkit-overflow-scrolling:touch]"
      >
        {/* A centered reading column, so lines don't stretch edge-to-edge on a wide
            window. The scroll container stays full width so the scrollbar sits at the window edge.
            `min-w-0` lets the column shrink so a long unbreakable token wraps instead of forcing a
            horizontal scrollbar — wide blocks (code) scroll inside their own container instead. */}
        <div
          ref={contentRef}
          className="mx-auto flex w-full min-w-0 max-w-3xl flex-1 flex-col gap-2 px-4 py-4"
        >
          {rows.length === 0 && !working && emptyLabel ? (
            <div className="flex flex-1 items-center justify-center px-6 text-center text-[13px] text-[var(--soromi-text-faint)] leading-[1.5]">
              {emptyLabel}
            </div>
          ) : (
            <>
              {canLoadEarlier && (
                <button
                  type="button"
                  onClick={requestEarlier}
                  className="mx-auto cursor-pointer appearance-none rounded-full border border-[var(--soromi-border)] bg-transparent px-3 py-1 font-medium text-[12px] text-[var(--soromi-text-faint)] hover:bg-[var(--soromi-bg-hover)] hover:text-[var(--soromi-text-dim)]"
                >
                  Load earlier messages
                </button>
              )}
              {rows.map((row) => (
                <ChatRow key={row.key} row={row} />
              ))}
            </>
          )}
          {tail ?? <StreamingTail text={streaming?.trim() ? streaming : ''} />}
          {working && !approvals?.length && (
            <WorkingIndicator since={workingSince} tokens={contextTokens} />
          )}
          {approvals?.map((approval) => (
            <Approval
              key={approval.id}
              approval={approval}
              onAllow={(values) => onApproval?.(approval.id, true, values)}
              onDeny={() => onApproval?.(approval.id, false)}
            />
          ))}
        </div>
      </div>
      <div className="relative">
        {/* While the agent works, amber dots rise behind the composer and breathe with it. */}
        {working && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-5 bottom-0">
            <DotField color="var(--soromi-amber)" {...WORKING_FIELD} />
          </div>
        )}
        <div className="relative mx-auto w-full max-w-3xl px-4 pt-1 pb-3">
          <ComposerTray>
            {contextTokens != null && runCommand && (
              <ContextBanner
                tokens={contextTokens}
                limit={contextLimit}
                busy={commandPending !== null}
                pending={commandPending}
                onCompact={() => runCommand('/compact')}
                onClear={() => runCommand('/clear')}
              />
            )}
            <AgentsPanel subagents={subagents ?? []} onStop={onStop} onOpen={onOpenAgent} />
            {onUnqueue && (
              <QueuePanel
                queued={queued ?? []}
                paused={queuePaused}
                disabled={disabled}
                onUnqueue={onUnqueue}
                onEdit={onEditQueued}
                loadText={loadQueuedText}
              />
            )}
          </ComposerTray>
          <Composer
            disabled={disabled || commandPending !== null}
            disabledLabel={
              commandPending === '/compact'
                ? 'Compacting…'
                : commandPending === '/clear'
                  ? 'Clearing…'
                  : undefined
            }
            working={working}
            placeholder={placeholder}
            onSend={onSend}
            onQueue={onQueue}
            onStop={onStop}
            commands={commands ?? []}
            permissionMode={permissionMode}
            onPermissionMode={onPermissionMode}
            model={model}
            effort={effort}
            onModel={onModel}
            account={account}
            accountIcon={accountIcon}
            agent={agent}
            agentOptions={agentOptions}
            onAgent={onAgent}
            onHandOver={onHandOver}
            savedModel={savedModel}
            draftKey={draftKey}
          />
        </div>
      </div>
    </div>
  )
}
