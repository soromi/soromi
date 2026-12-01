import { useEffect, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'

//Packages
import {
  githubMarkdown,
  groupPullRequests,
  pullNumberOf,
  repoKey,
  repoLabel,
  repoNameOf,
  reviewPrompt,
  searchPullRequests,
  sessionAge,
  sessionAgentFor,
  useClientStore,
  useTransport,
  workspaceColor,
} from '@soromi/client'
import { CALM_FIELD, DotField, Markdown, cn } from '@soromi/ui'

//Store
import { useAppStore } from '@/stores/app-store'

//Utils
import { openExternal } from '@/lib/host'

//Components
import { RepoPicker } from '@/features/git/repo-picker'
import { Chevron, SearchGlyph, useMinuteClock } from '@/features/sidebar/shared'

//Types
import type { PullGroupId } from '@soromi/client'
import type { PullCommentKind, PullRequestSummary } from '@soromi/protocol'

/** The color each group's square is drawn in. */
const GROUP_COLOR: Record<PullGroupId, string> = {
  review: 'var(--soromi-info)',
  action: 'var(--soromi-danger)',
  waiting: 'var(--soromi-amber)',
  ready: 'var(--soromi-accent)',
}

/** What a pull request's chip says of it, and in what color: the one thing most worth knowing. */
function pullStatus(pull: PullRequestSummary): { label: string; color: string } {
  if (pull.draft) return { label: 'Draft', color: 'var(--soromi-text-faint)' }
  if (pull.merge === 'conflicting')
    return { label: 'Merge conflict', color: 'var(--soromi-danger)' }
  if (pull.checks === 'failing') return { label: 'Checks failed', color: 'var(--soromi-danger)' }
  if (pull.review === 'changes-requested') {
    return { label: 'Changes requested', color: 'var(--soromi-danger)' }
  }
  if (pull.review === 'approved') return { label: 'Approved', color: 'var(--soromi-info)' }
  if (pull.checks === 'pending')
    return { label: 'Checks running', color: 'var(--soromi-amber-text)' }
  return { label: 'Open', color: 'var(--soromi-accent)' }
}

const EMPTY = 'px-3 py-[26px] text-center text-[12.5px] text-[var(--soromi-text-faint)]'
const MONO = '[font-family:var(--soromi-font-mono)]'
const CHIP = 'rounded-[6px] bg-[var(--soromi-bg-hover)] px-2 py-[3px] text-[11px]'
const QUIET_BUTTON =
  'inline-flex cursor-pointer appearance-none items-center gap-[5px] rounded-[7px] border-none bg-transparent px-2 py-[5px] text-[12.5px] text-[var(--soromi-text-faint)] hover:bg-[var(--soromi-bg-hover)] hover:text-[var(--soromi-text)]'

/**
 * The Code review tab: the pull requests of the workspace's repository that concern the person,
 * grouped by what they need (to review, stuck, waiting, ready), searchable by text, number or
 * link; one opens in place, with its description and remarks, and can be handed to an agent to
 * review in a chat of its own. The repository follows the Git tab's choice.
 */
export function ReviewPanel() {
  const transport = useTransport()
  const now = useMinuteClock()
  const { active, folder, repos, data, select, selectGitFolder } = useAppStore(
    useShallow((s) => {
      const folder = s.active ? (s.gitFolder[s.active] ?? '') : ''
      return {
        active: s.active,
        folder,
        repos: s.active ? s.gitRepos[s.active] : undefined,
        data: s.active ? s.pulls[repoKey(s.active, folder)] : undefined,
        select: s.select,
        selectGitFolder: s.selectGitFolder,
      }
    }),
  )
  const accent = useClientStore((s) => {
    const home = s.workspaces.find((w) => w.name === active)
    return home ? workspaceColor(home.name, home.color) : '#3ecf8e'
  })
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<number | null>(null)
  const key = active ? repoKey(active, folder) : ''

  // The repositories to offer come with the git status; the list, from GitHub, once per
  // repository (the poll keeps it fresh afterwards).
  useEffect(() => {
    if (active && repos === undefined) {
      transport.send({ type: 'git-status', workspace: active, folder })
    }
  }, [active, folder, repos, transport])
  useEffect(() => {
    if (active && data === undefined) {
      transport.send({ type: 'pull-requests', workspace: active, folder, fresh: false })
    }
  }, [active, folder, data, transport])
  // Another repository: back to its list, from the top.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` is the trigger on purpose.
  useEffect(() => {
    setOpen(null)
    setQuery('')
  }, [key])

  if (!active) {
    return <div className={EMPTY}>Open a workspace to see its pull requests.</div>
  }
  const refresh = () =>
    transport.send({ type: 'pull-requests', workspace: active, folder, fresh: true })
  const pulls = data?.pulls ?? []

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-none items-center gap-2 border-[var(--soromi-border-subtle)] border-b px-3 pt-2.5 pb-2">
        <span className="flex text-[var(--soromi-text-faint)]">
          <RepoGlyph />
        </span>
        {repos && repos.length > 1 ? (
          <RepoPicker
            folder={folder}
            repos={repos}
            onSelect={(next) => selectGitFolder(active, next)}
          />
        ) : (
          <span className="min-w-0 truncate text-[12.5px] text-[var(--soromi-text-dim)]">
            {data?.repo ?? repoLabel(folder)}
          </span>
        )}
        <span className="flex-1" />
        <button
          type="button"
          title="Ask GitHub again"
          aria-label="Refresh"
          onClick={refresh}
          className="flex h-6 w-6 cursor-pointer appearance-none items-center justify-center rounded-[6px] border-none bg-transparent text-[var(--soromi-text-faint)] hover:bg-[var(--soromi-bg-hover)] hover:text-[var(--soromi-text)]"
        >
          <RefreshGlyph />
        </button>
      </div>

      {open !== null ? (
        <PullDetail
          workspace={active}
          folder={folder}
          number={open}
          listed={pulls.find((pull) => pull.number === open)}
          repo={data?.repo}
          now={now}
          onBack={() => setOpen(null)}
          onSelectWorkspace={select}
        />
      ) : (
        <PullList
          data={data}
          query={query}
          onQuery={setQuery}
          now={now}
          accent={accent}
          onOpen={setOpen}
        />
      )}
    </div>
  )
}

/** The list: a search, then the groups. */
function PullList({
  data,
  query,
  onQuery,
  now,
  accent,
  onOpen,
}: {
  data: { repo?: string; pulls: PullRequestSummary[]; error?: string } | undefined
  query: string
  onQuery: (query: string) => void
  now: number
  /** The workspace's color, for the field behind "all caught up". */
  accent: string
  onOpen: (number: number) => void
}) {
  const [closed, setClosed] = useState<Partial<Record<PullGroupId, boolean>>>({})
  const found = data ? searchPullRequests(data.pulls, query) : []
  const groups = groupPullRequests(found)
  const asked = pullNumberOf(query)
  const repoName = data?.repo ? repoNameOf(data.repo) : null

  return (
    <>
      <div className="flex-none px-3 pt-2.5 pb-0.5">
        <div className="flex items-center gap-2 rounded-[9px] border border-[var(--soromi-border)] px-2.5 focus-within:border-[var(--soromi-accent)]">
          <span className="flex text-[var(--soromi-text-faint)]">
            <SearchGlyph />
          </span>
          <input
            value={query}
            onChange={(event) => onQuery(event.currentTarget.value)}
            placeholder="Search, #number or paste a PR link"
            aria-label="Search pull requests"
            className="min-w-0 flex-1 border-none bg-transparent py-2 font-[inherit] text-[12.5px] text-[var(--soromi-text)] outline-none placeholder:text-[var(--soromi-text-ghost)]"
          />
          {query && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => onQuery('')}
              className="flex h-[18px] w-[18px] cursor-pointer appearance-none items-center justify-center rounded-[5px] border-none bg-transparent p-0 text-[var(--soromi-text-faint)] hover:text-[var(--soromi-text)]"
            >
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
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          )}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pt-0.5 pb-3.5">
        {data === undefined ? (
          <div className={EMPTY}>Asking GitHub…</div>
        ) : data.error ? (
          <div className={EMPTY}>{data.error}</div>
        ) : data.pulls.length === 0 ? (
          <div className="px-3 pt-7 pb-2.5 text-center">
            <div aria-hidden="true" className="relative mx-auto h-[90px] w-[220px]">
              <DotField color={accent} {...CALM_FIELD} />
            </div>
            <div className="mt-2 text-[14px] text-[var(--soromi-text)]">All caught up</div>
            <div className="mt-[3px] text-[12.5px] text-[var(--soromi-text-faint)]">
              No pull requests waiting{data.repo ? ` in ${repoNameOf(data.repo)}` : ''}.
            </div>
          </div>
        ) : found.length === 0 ? (
          <div className={EMPTY}>
            <div>No pull request matches “{query.trim()}”.</div>
            {asked !== null && (
              <button
                type="button"
                onClick={() => onOpen(asked)}
                className="mt-2.5 cursor-pointer appearance-none rounded-[7px] border border-[var(--soromi-border)] bg-transparent px-2.5 py-1 text-[12px] text-[var(--soromi-text-dim)] hover:border-[var(--soromi-accent)] hover:text-[var(--soromi-text)]"
              >
                Open #{asked}
              </button>
            )}
          </div>
        ) : (
          groups.map((group) => {
            const isOpen = !closed[group.id]
            return (
              <div key={group.id}>
                <button
                  type="button"
                  onClick={() => setClosed((prev) => ({ ...prev, [group.id]: isOpen }))}
                  className="flex w-full cursor-pointer appearance-none items-center gap-2 border-none bg-transparent px-1.5 pt-3 pb-1.5 text-left"
                >
                  <span className="flex h-2.5 w-2.5 items-center justify-center text-[var(--soromi-text-faint)]">
                    <Chevron open={isOpen} />
                  </span>
                  <span
                    className="h-[7px] w-[7px] flex-none rounded-[2px]"
                    style={{ background: GROUP_COLOR[group.id] }}
                  />
                  <span className="font-semibold text-[11.5px] text-[var(--soromi-text-dim)]">
                    {group.label}
                  </span>
                  <span className="text-[11.5px] text-[var(--soromi-text-faint)] tabular-nums">
                    {group.pulls.length}
                  </span>
                </button>
                {isOpen &&
                  group.pulls.map((pull) => (
                    <PullRow
                      key={pull.number}
                      pull={pull}
                      repoName={repoName}
                      now={now}
                      onOpen={onOpen}
                    />
                  ))}
              </div>
            )
          })
        )}
      </div>
    </>
  )
}

/** One pull request in the list: its number and title, where it goes, its size, its age. */
function PullRow({
  pull,
  repoName,
  now,
  onOpen,
}: {
  pull: PullRequestSummary
  repoName: string | null
  now: number
  onOpen: (number: number) => void
}) {
  const status = pullStatus(pull)
  return (
    <button
      type="button"
      onClick={() => onOpen(pull.number)}
      className="flex w-full cursor-pointer appearance-none items-start gap-[9px] rounded-[8px] border-none bg-transparent px-2 py-2 text-left hover:bg-[var(--soromi-bg-hover)]"
    >
      <span className="mt-0.5 flex flex-none" style={{ color: status.color }} title={status.label}>
        <PullGlyph />
      </span>
      <span className="min-w-0 flex-1 leading-[1.45]">
        <span className="block truncate text-[13px]">
          <span className="mr-[7px] text-[var(--soromi-text-faint)]">
            {repoName ? `${repoName}#${pull.number}` : `#${pull.number}`}
          </span>
          <span className="text-[var(--soromi-text)]">{pull.title}</span>
        </span>
        <span className="block truncate text-[11.5px] text-[var(--soromi-text-faint)]">
          {pull.base} ← <span className={cn(MONO, 'mr-[7px] text-[11px]')}>{pull.head}</span>
          <span className="mr-1 text-[var(--soromi-accent)]">+{pull.additions}</span>
          <span className="text-[var(--soromi-danger)]">-{pull.deletions}</span>
          {pull.ticket && ` · via ${pull.ticket}`}
        </span>
      </span>
      <span className="mt-0.5 flex-none text-[11px] text-[var(--soromi-text-faint)] tabular-nums">
        {sessionAge(pull.updatedAt, now)}
      </span>
    </button>
  )
}

/** One pull request in full. Fetched when opened, listed or not. */
function PullDetail({
  workspace,
  folder,
  number,
  listed,
  repo,
  now,
  onBack,
  onSelectWorkspace,
}: {
  workspace: string
  folder: string
  number: number
  listed: PullRequestSummary | undefined
  repo: string | undefined
  now: number
  onBack: () => void
  onSelectWorkspace: (name: string) => void
}) {
  const transport = useTransport()
  const state = useAppStore((s) => s.pullDetails[`${repoKey(workspace, folder)}#${number}`])
  const setPendingDraft = useAppStore((s) => s.setPendingDraft)
  const { bindings, profiles, template } = useClientStore(
    useShallow((s) => ({
      bindings: s.workspaces.find((w) => w.name === workspace)?.accounts ?? [],
      profiles: s.accounts,
      template: s.reviewTemplate,
    })),
  )
  useEffect(() => {
    if (state === undefined) {
      transport.send({ type: 'pull-request', workspace, folder, number })
    }
  }, [state, workspace, folder, number, transport])
  // The message a review opens with, as the person wrote it in Settings, once known.
  useEffect(() => {
    if (template === undefined) transport.send({ type: 'get-review-template' })
  }, [template, transport])

  const summary = state?.detail?.summary ?? listed
  const repoName = repo ? repoNameOf(repo) : null

  // Opens a chat with the review request in its composer, for the person to change or send.
  const startReview = () => {
    if (!summary || !repo) return
    const { agent, account } = sessionAgentFor(bindings, profiles)
    setPendingDraft(workspace, reviewPrompt(repo, summary, template))
    transport.send({ type: 'open-session', workspace, agent, account, mode: 'chat' })
    onSelectWorkspace(workspace)
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="flex items-center gap-1.5 px-3 pt-2.5">
        <button type="button" onClick={onBack} className={cn(QUIET_BUTTON, 'pl-1')}>
          <svg
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M15 5l-7 7 7 7" />
          </svg>
          Pull requests
        </button>
        <span className="flex-1" />
        <span className="text-[12px] text-[var(--soromi-text-faint)]">
          {repoName ? `${repoName}#${number}` : `#${number}`}
        </span>
      </div>

      {!summary ? (
        <div className={EMPTY}>{state?.error ?? 'Asking GitHub…'}</div>
      ) : (
        <>
          <div className="px-4 pt-3">
            <h3 className="m-0 font-semibold text-[16px] text-[var(--soromi-text)] leading-[1.4]">
              {summary.title}
            </h3>
            <div className="mt-2 text-[12px] text-[var(--soromi-text-faint)] leading-[1.6]">
              <span className="text-[var(--soromi-text-dim)]">{summary.author}</span> wants to merge
              into <span className={cn(MONO, 'text-[11.5px]')}>{summary.base}</span> from{' '}
              <span className={cn(MONO, 'text-[11.5px]')}>{summary.head}</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <span className={CHIP} style={{ color: pullStatus(summary).color }}>
                {pullStatus(summary).label}
              </span>
              <span className={CHIP}>
                <span className="mr-1 text-[var(--soromi-accent)]">+{summary.additions}</span>
                <span className="text-[var(--soromi-danger)]">-{summary.deletions}</span>
              </span>
              <span className={cn(CHIP, 'text-[var(--soromi-text-faint)]')}>
                {summary.changedFiles} {summary.changedFiles === 1 ? 'file' : 'files'}
              </span>
              {summary.ticket && (
                <span className={cn(CHIP, 'text-[var(--soromi-text-faint)]')}>
                  {summary.ticket}
                </span>
              )}
            </div>
            <div className="mt-3.5 flex items-center gap-2">
              <button
                type="button"
                onClick={startReview}
                disabled={!repo}
                className="inline-flex cursor-pointer appearance-none items-center gap-[7px] rounded-[8px] border-none bg-[var(--soromi-accent)] px-3 py-[7px] font-semibold text-[12.5px] text-[var(--soromi-accent-on)] hover:bg-[var(--soromi-accent-hover)] disabled:cursor-default disabled:opacity-60"
              >
                <PullGlyph />
                Review in a session
              </button>
              <button
                type="button"
                onClick={() => openExternal(summary.url)}
                className={QUIET_BUTTON}
              >
                Open on GitHub
                <svg
                  width="11"
                  height="11"
                  viewBox="0 0 20 20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M8 5h7v7M15 5l-9 9" />
                </svg>
              </button>
            </div>
          </div>

          <section className="mt-[18px] border-[var(--soromi-border-subtle)] border-t px-4 pt-3.5">
            <h4 className="m-0 mb-2 font-normal text-[10.5px] text-[var(--soromi-text-faint)] uppercase tracking-[0.09em]">
              Description
            </h4>
            {state?.detail ? (
              state.detail.body.trim() ? (
                <Markdown className="text-[13px] text-[var(--soromi-text-dim)] leading-[1.6]">
                  {githubMarkdown(state.detail.body)}
                </Markdown>
              ) : (
                <div className="text-[12.5px] text-[var(--soromi-text-faint)]">No description.</div>
              )
            ) : (
              <div className="text-[12.5px] text-[var(--soromi-text-faint)]">
                {state?.error ?? 'Loading…'}
              </div>
            )}
          </section>

          {state?.detail && (
            <section className="mt-[18px] border-[var(--soromi-border-subtle)] border-t px-4 pt-3.5 pb-[18px]">
              <h4 className="m-0 mb-2.5 font-normal text-[10.5px] text-[var(--soromi-text-faint)] uppercase tracking-[0.09em]">
                Comments · {state.detail.comments.length}
              </h4>
              {state.detail.comments.length === 0 && (
                <div className="text-[12.5px] text-[var(--soromi-text-faint)]">
                  No comments yet.
                </div>
              )}
              {state.detail.comments.map((comment, index) => (
                <div
                  // biome-ignore lint/suspicious/noArrayIndexKey: remarks have no id on the wire.
                  key={index}
                  className="mb-2 rounded-[10px] bg-[var(--soromi-bg-hover)] px-3 py-2.5"
                >
                  <div className="flex items-center gap-2 text-[12px]">
                    <span className="font-medium text-[var(--soromi-text)]">{comment.author}</span>
                    <CommentTag kind={comment.kind} />
                    <span className="flex-1" />
                    <span className="text-[11px] text-[var(--soromi-text-faint)]">
                      {sessionAge(comment.createdAt, now)}
                    </span>
                  </div>
                  {comment.path && (
                    <div className={cn(MONO, 'mt-1.5 text-[11px] text-[var(--soromi-text-faint)]')}>
                      {comment.path}
                    </div>
                  )}
                  {comment.body.trim() && (
                    <Markdown className="mt-1.5 text-[12.5px] text-[var(--soromi-text-dim)] leading-[1.55]">
                      {githubMarkdown(comment.body)}
                    </Markdown>
                  )}
                </div>
              ))}
            </section>
          )}
        </>
      )}
    </div>
  )
}

/** A review's verdict beside its author; nothing for a plain comment. */
function CommentTag({ kind }: { kind: PullCommentKind }) {
  if (kind === 'comment') return null
  const [label, color] =
    kind === 'approved'
      ? ['Approved', 'var(--soromi-accent)']
      : kind === 'changes-requested'
        ? ['Changes requested', 'var(--soromi-danger)']
        : ['Reviewed', 'var(--soromi-text-faint)']
  return (
    <span
      className="rounded-[4px] px-1.5 py-px text-[10.5px]"
      style={{ color, background: `color-mix(in srgb, ${color} 14%, transparent)` }}
    >
      {label}
    </span>
  )
}

function PullGlyph() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="6" cy="6" r="2.2" />
      <circle cx="6" cy="18" r="2.2" />
      <circle cx="18" cy="18" r="2.2" />
      <path d="M6 8.2v7.6M18 15.8V9a3 3 0 0 0-3-3h-4" />
      <path d="M13 3.5L10.5 6 13 8.5" />
    </svg>
  )
}

function RepoGlyph() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z" />
      <path d="M5 17a3 3 0 0 1 3-3h11" />
    </svg>
  )
}

function RefreshGlyph() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M20 12a8 8 0 1 1-2.3-5.6L20 8.5" />
      <path d="M20 3.5v5h-5" />
    </svg>
  )
}
