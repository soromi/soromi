import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'

//Packages
import {
  agentOptionKey,
  agentOptionsFor,
  groupSessions,
  searchSessions,
  sessionAgentFor,
  sessionLabel,
  useClientStore,
  useTransport,
  viewedStatus,
  workspaceColor,
} from '@soromi/client'
import {
  ConfirmDialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  cn,
} from '@soromi/ui'

//Store
import { useAppStore } from '@/stores/app-store'

//Components
import { ProviderIcon } from '@/shared/provider-icon'
import { NeedsYouCard } from './needs-you'
import { SessionRow } from './session-row'
import { AGENT_STATE, Chevron, Dot, ICON_BUTTON, SearchGlyph, WorkspaceChip } from './shared'

//Icons
import SettingsSvg from '@/assets/icons/settings.svg?react'

//Types
import type { SessionBucket } from '@soromi/client'
import type { SessionSummary, WorkspaceSummary } from '@soromi/protocol'

/** Stable stand-ins for a workspace that is not there, so nothing is worked out again for them. */
const NO_SESSIONS: SessionSummary[] = []
const NO_BINDINGS: WorkspaceSummary['accounts'] = []

/** The section label over the sessions and inside a group's header. */
const SECTION_LABEL = 'text-[10.5px] text-[var(--soromi-text-faint)] uppercase tracking-[0.09em]'

/** The quiet "+ New" at the right of the Sessions label. */
const NEW_CLASS =
  'inline-flex cursor-pointer appearance-none items-center gap-[5px] rounded-[6px] border-none bg-transparent px-[7px] py-[3px] text-[11.5px] text-[var(--soromi-text-faint)] hover:bg-[var(--soromi-bg-hover)] hover:text-[var(--soromi-accent)] data-[state=open]:text-[var(--soromi-accent)]'

/** Which groups start open: the pinned ones, today's and this week's; older ones stay folded. */
const OPEN_GROUPS: Record<SessionBucket, boolean> = {
  pinned: true,
  today: true,
  week: true,
  older: false,
}

/**
 * The list beside the rail: the "Needs you" card, then the active workspace: its name, settings,
 * a search of every workspace's sessions, and its own sessions: the pinned ones, then by day
 * (today, this week, older),
 * with "Earlier conversations" at the end for the ones that were closed.
 */
export function WorkspacePane({ now }: { now: number }) {
  const transport = useTransport()
  const { workspaces, profiles } = useClientStore(
    useShallow((s) => ({ workspaces: s.workspaces, profiles: s.accounts })),
  )
  const {
    active,
    activeSession,
    seen,
    select,
    selectSession,
    openWorkspaceSettings,
    openConversations,
    openCreateSpace,
  } = useAppStore(
    useShallow((s) => ({
      active: s.active,
      activeSession: s.activeSession,
      seen: s.seen,
      select: s.select,
      selectSession: s.selectSession,
      openWorkspaceSettings: s.openWorkspaceSettings,
      openConversations: s.openConversations,
      openCreateSpace: s.openCreateSpace,
    })),
  )
  const workspace = workspaces.find((w) => w.name === active) ?? workspaces[0]

  // Account profiles, so a "New" session binds to the right one.
  useEffect(() => {
    transport.send({ type: 'list-accounts' })
  }, [transport])

  // Search across every workspace's sessions: the field opens from the header and closes on Escape
  // or on picking a result.
  const [query, setQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (searchOpen) searchRef.current?.focus()
  }, [searchOpen])
  const closeSearch = () => {
    setSearchOpen(false)
    setQuery('')
  }
  const hits = useMemo(() => searchSessions(workspaces, query), [workspaces, query])

  const [openGroups, setOpenGroups] = useState(OPEN_GROUPS)
  // A group's "Close all", waiting to be confirmed: the idle sessions it would close.
  const [closing, setClosing] = useState<SessionSummary[] | null>(null)

  const workspaceName = workspace?.name
  const handleSelect = useCallback(
    (id: string) => {
      if (workspaceName) selectSession(workspaceName, id)
    },
    [workspaceName, selectSession],
  )
  const handleRename = useCallback(
    (id: string, title: string) => transport.send({ type: 'rename-session', session: id, title }),
    [transport],
  )
  const handlePin = useCallback(
    (id: string, pinned: boolean) => transport.send({ type: 'pin-session', session: id, pinned }),
    [transport],
  )
  const handleClose = useCallback(
    (id: string) => transport.send({ type: 'close-session', session: id }),
    [transport],
  )

  // Worked out again only when what they are made from changes: this pane draws whenever a session
  // anywhere does (another workspace's status, its line of activity), which leaves these as they were.
  const current = workspaceName ? activeSession[workspaceName] : undefined
  const sessions = workspace?.sessions ?? NO_SESSIONS
  const bound = workspace?.accounts ?? NO_BINDINGS
  // Each session's status as this window shows it: a turn that ended since it was last in view
  // reads as finished; the one on screen is always seen.
  const statusOf = useCallback(
    (session: SessionSummary) =>
      viewedStatus(session, session.id === current ? Number.POSITIVE_INFINITY : seen[session.id]),
    [current, seen],
  )
  const groups = useMemo(() => groupSessions(sessions, now, statusOf), [sessions, now, statusOf])
  // The agents "New" offers: the workspace's bound agents; more than one turns it into a picker.
  // Each starts a chat (a session can be switched to a terminal later).
  const newSessionAgents = useMemo(() => agentOptionsFor(bound, profiles, false), [bound, profiles])

  if (!workspace) {
    return (
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
          <p className="m-0 text-[12.5px] text-[var(--soromi-text-faint)] leading-[1.5]">
            No workspaces yet. Point Soromi at a folder to start.
          </p>
          <button
            type="button"
            onClick={openCreateSpace}
            className="cursor-pointer appearance-none rounded-[8px] border border-[var(--soromi-accent-border)] bg-transparent px-3 py-1.5 font-medium text-[12.5px] text-[var(--soromi-accent)] hover:bg-[color-mix(in_srgb,var(--soromi-accent)_12%,transparent)]"
          >
            New workspace
          </button>
        </div>
      </div>
    )
  }

  const openNewSession = (choice?: { agent: string; account?: string }) => {
    const { agent, account } = sessionAgentFor(workspace.accounts, profiles, choice)
    transport.send({
      type: 'open-session',
      workspace: workspace.name,
      agent,
      account,
      mode: 'chat',
    })
    select(workspace.name)
  }

  // "Close all" on a group closes its idle sessions, but not the one in view nor one holding
  // queued messages. Their conversations stay under "Earlier conversations".
  const closable = (list: SessionSummary[]) =>
    list.filter((s) => statusOf(s) === 'idle' && s.id !== current && !s.queued?.length)

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <NeedsYouCard now={now} />

      <div className="flex h-[46px] flex-none items-center gap-2 pt-1 pr-2 pb-0.5 pl-3.5">
        <span className="min-w-0 truncate font-semibold text-[14px] text-[var(--soromi-text)]">
          {workspace.name}
        </span>
        <span className="flex-1" />
        <button
          type="button"
          title="Search sessions"
          aria-label="Search sessions"
          onClick={() => (searchOpen ? closeSearch() : setSearchOpen(true))}
          className={cn(
            ICON_BUTTON,
            searchOpen && 'bg-[var(--soromi-bg-hover)] text-[var(--soromi-text-dim)]',
          )}
        >
          <SearchGlyph />
        </button>
        <button
          type="button"
          title="Workspace settings"
          aria-label="Workspace settings"
          onClick={() => openWorkspaceSettings(workspace.name)}
          className={ICON_BUTTON}
        >
          <SettingsSvg width={15} height={15} />
        </button>
      </div>

      {searchOpen && (
        <div className="flex-none px-2.5 pb-2.5">
          <div className="flex items-center gap-2 rounded-lg border border-[var(--soromi-border-subtle)] bg-[var(--soromi-bg-app)] px-[9px] focus-within:border-[var(--soromi-accent)]">
            <span className="flex text-[var(--soromi-text-ghost)]">
              <SearchGlyph />
            </span>
            <input
              ref={searchRef}
              value={query}
              onChange={(e) => setQuery(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') closeSearch()
              }}
              placeholder="Search sessions in every workspace"
              aria-label="Search sessions in every workspace"
              className="min-w-0 flex-1 border-none bg-transparent py-[7px] font-[inherit] text-[12.5px] text-[var(--soromi-text)] outline-none placeholder:text-[var(--soromi-text-ghost)]"
            />
          </div>
        </div>
      )}

      {searchOpen && query.trim() ? (
        <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2.5 pb-3">
          {hits.map(({ workspace: name, session }) => {
            const home = workspaces.find((w) => w.name === name)
            const peers = home?.sessions ?? [session]
            const state = AGENT_STATE[viewedStatus(session, seen[session.id])]
            return (
              <button
                type="button"
                key={session.id}
                onClick={() => {
                  select(name)
                  selectSession(name, session.id)
                  closeSearch()
                }}
                className="flex w-full cursor-pointer appearance-none items-center gap-[10px] rounded-[8px] border-none bg-transparent px-[9px] py-2 text-left hover:bg-[var(--soromi-bg-hover)]"
              >
                <Dot color={state.dot} pulse={state.pulse} size={6} />
                <span className="min-w-0 flex-1 truncate text-[13px] text-[var(--soromi-text-dim)]">
                  {sessionLabel(session, peers)}
                </span>
                <WorkspaceChip name={name} color={workspaceColor(name, home?.color)} />
              </button>
            )
          })}
          {hits.length === 0 && (
            <div className="px-3 py-[22px] text-center text-[12.5px] text-[var(--soromi-text-faint)]">
              No session matches.
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between px-3.5 pt-0.5 pb-1.5">
            <span className={SECTION_LABEL}>Sessions</span>
            {newSessionAgents.length <= 1 ? (
              <button
                type="button"
                onClick={() => openNewSession(newSessionAgents[0])}
                className={NEW_CLASS}
              >
                <NewGlyph />
                New
              </button>
            ) : (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button type="button" className={NEW_CLASS}>
                    <NewGlyph />
                    New
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-[190px]">
                  {newSessionAgents.map((choice) => (
                    <DropdownMenuItem
                      key={agentOptionKey(choice.agent, choice.account)}
                      onSelect={() => openNewSession(choice)}
                      className="flex items-center gap-2"
                    >
                      <ProviderIcon provider={choice.agent} size={14} />
                      <span className="text-[13px]">{choice.label}</span>
                      <span className="ml-auto text-[11px] text-[var(--soromi-text-faint)]">
                        {choice.accountLabel}
                      </span>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto overflow-x-hidden px-2 pb-3">
            {groups.map((group) => {
              const open = openGroups[group.id]
              // Today's are being worked on, and pinned ones are kept on purpose: neither offers
              // "Close all".
              const toClose =
                group.id === 'today' || group.id === 'pinned' ? [] : closable(group.sessions)
              return (
                <div key={group.id} className="group/day">
                  <div className="flex items-center">
                    <button
                      type="button"
                      onClick={() => setOpenGroups((prev) => ({ ...prev, [group.id]: !open }))}
                      className="flex flex-1 cursor-pointer appearance-none items-center gap-[7px] border-none bg-transparent px-2 pt-[9px] pb-[5px] text-left text-[var(--soromi-text-faint)] hover:text-[var(--soromi-text-dim)]"
                    >
                      <span className="flex h-2.5 w-2.5 items-center justify-center">
                        <Chevron open={open} />
                      </span>
                      <span className="font-semibold text-[11px] tracking-[0.04em]">
                        {group.label}
                      </span>
                      <span className="text-[11px] tabular-nums">{group.sessions.length}</span>
                    </button>
                    {toClose.length > 0 && (
                      <button
                        type="button"
                        title={`Close ${toClose.length} idle ${toClose.length === 1 ? 'session' : 'sessions'}; their conversations stay under Earlier conversations`}
                        onClick={() => setClosing(toClose)}
                        className="flex-none cursor-pointer appearance-none border-none bg-transparent px-2 pt-1.5 pb-0.5 text-[11px] text-[var(--soromi-text-faint)] opacity-0 transition-opacity hover:text-[var(--soromi-danger)] focus-visible:opacity-100 group-hover/day:opacity-100"
                      >
                        Close all
                      </button>
                    )}
                  </div>
                  {open &&
                    group.sessions.map((session) => (
                      <SessionRow
                        key={session.id}
                        session={session}
                        label={sessionLabel(session, sessions)}
                        status={statusOf(session)}
                        active={session.id === current}
                        pinned={session.pinned != null}
                        now={now}
                        onSelect={handleSelect}
                        onRename={handleRename}
                        onPin={handlePin}
                        onClose={handleClose}
                      />
                    ))}
                </div>
              )
            })}
            {sessions.length === 0 && (
              <div className="px-3 py-[26px] text-center text-[12.5px] text-[var(--soromi-text-faint)]">
                No sessions yet.
              </div>
            )}
            <button
              type="button"
              onClick={() => openConversations(workspace.name)}
              className="mt-1.5 flex cursor-pointer appearance-none items-center justify-between rounded-[8px] border-none bg-transparent px-2.5 py-[9px] text-left text-[12.5px] text-[var(--soromi-text-faint)] hover:bg-[var(--soromi-bg-hover)] hover:text-[var(--soromi-text-dim)]"
            >
              <span>Earlier conversations</span>
              <Chevron open={false} size={12} />
            </button>
          </div>
        </>
      )}

      <ConfirmDialog
        open={closing !== null}
        onOpenChange={(open) => {
          if (!open) setClosing(null)
        }}
        title={`Close ${closing?.length ?? 0} idle ${closing?.length === 1 ? 'session' : 'sessions'} in ${workspace.name}?`}
        destructive
        confirmLabel={`Close ${closing?.length ?? 0}`}
        onConfirm={() => {
          for (const session of closing ?? []) handleClose(session.id)
          setClosing(null)
        }}
      >
        <p className="m-0 text-[13.5px] text-[var(--soromi-text-faint)] leading-[1.55]">
          They stop and leave the sidebar. Anything running, waiting or blocked in this group is
          left alone, and you can still find closed sessions under Earlier conversations.
        </p>
      </ConfirmDialog>
    </div>
  )
}

/** The little `+` that leads "New". */
function NewGlyph() {
  return (
    <svg
      width="11"
      height="11"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}
