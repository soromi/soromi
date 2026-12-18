//Types
import type { PullRequestSummary } from '@soromi/protocol'

/** Why a pull request is in front of the person, as the list groups them. */
export type PullGroupId = 'review' | 'action' | 'waiting' | 'ready'

export interface PullGroup {
  id: PullGroupId
  label: string
  pulls: PullRequestSummary[]
}

const GROUPS: { id: PullGroupId; label: string }[] = [
  { id: 'review', label: 'Needs your review' },
  { id: 'action', label: 'Needs action' },
  { id: 'waiting', label: 'Waiting for review or checks' },
  { id: 'ready', label: 'Ready to merge' },
]

/**
 * Where a pull request sits: asked of the person to review; stuck (a check failed, changes were
 * asked, it conflicts); good to go (approved, checks done, no conflict, not a draft); or waiting
 * on others.
 */
export function pullGroupOf(pull: PullRequestSummary): PullGroupId {
  if (pull.reviewRequested && !pull.mine) return 'review'
  if (
    pull.checks === 'failing' ||
    pull.review === 'changes-requested' ||
    pull.merge === 'conflicting'
  ) {
    return 'action'
  }
  if (pull.review === 'approved' && pull.checks !== 'pending' && !pull.draft) return 'ready'

  return 'waiting'
}

/** What a pull request's chip is coloured by. */
export type PullTone = 'quiet' | 'bad' | 'info' | 'warn' | 'good'

/** What a pull request's chip says of it: the one thing most worth knowing. */
export function pullStatus(
  pull: Pick<PullRequestSummary, 'draft' | 'merge' | 'checks' | 'review'>,
): { label: string; tone: PullTone } {
  if (pull.draft) return { label: 'Draft', tone: 'quiet' }
  if (pull.merge === 'conflicting') return { label: 'Merge conflict', tone: 'bad' }
  if (pull.checks === 'failing') return { label: 'Checks failed', tone: 'bad' }
  if (pull.review === 'changes-requested') return { label: 'Changes requested', tone: 'bad' }
  if (pull.review === 'approved') return { label: 'Approved', tone: 'info' }
  if (pull.checks === 'pending') return { label: 'Checks running', tone: 'warn' }
  return { label: 'Open', tone: 'good' }
}

/** A repository's pull requests by group, in the order shown, most recently changed first within
 * each, without the empty groups. */
export function groupPullRequests(pulls: PullRequestSummary[]): PullGroup[] {
  const sorted = [...pulls].sort((a, b) => b.updatedAt - a.updatedAt)

  return GROUPS.map((group) => ({
    ...group,
    pulls: sorted.filter((pull) => pullGroupOf(pull) === group.id),
  })).filter((group) => group.pulls.length > 0)
}

/** How many of a repository's pull requests want something of the person: the ones to review and
 * the stuck ones. That is the badge. */
export function pullsNeedingMe(pulls: PullRequestSummary[]): number {
  return pulls.filter((pull) => {
    const group = pullGroupOf(pull)
    return group === 'review' || group === 'action'
  }).length
}

/** The number a query names: `412`, `#412`, or a pull request's link. */
export function pullNumberOf(query: string): number | null {
  const trimmed = query.trim()
  const match = /^#?(\d{1,7})$/.exec(trimmed) ?? /\/pull\/(\d{1,7})(?:[/?#]|$)/.exec(trimmed)

  return match ? Number(match[1]) : null
}

/** The pull requests `query` finds: the one it numbers or links to, else those whose title,
 * branch, ticket or author holds it. All of them for a blank query. */
export function searchPullRequests(
  pulls: PullRequestSummary[],
  query: string,
): PullRequestSummary[] {
  const number = pullNumberOf(query)
  if (number !== null) return pulls.filter((pull) => pull.number === number)
  const needle = query.trim().toLowerCase()
  if (!needle) return pulls

  return pulls.filter(
    (pull) =>
      pull.title.toLowerCase().includes(needle) ||
      pull.head.toLowerCase().includes(needle) ||
      pull.author.toLowerCase().includes(needle) ||
      (pull.ticket?.toLowerCase().includes(needle) ?? false),
  )
}

/** A repository's own name, without its owner: `core` for `bookr/core`. */
export function repoNameOf(repo: string): string {
  return repo.split('/').pop() || repo
}

/** A field the review message can name, as the settings offer them. */
export interface ReviewVar {
  key: 'number' | 'repo' | 'title' | 'head' | 'base' | 'author' | 'url'
  label: string
  description: string
}

export const REVIEW_TEMPLATE_VARS: ReviewVar[] = [
  { key: 'number', label: 'PR number', description: 'The pull request number' },
  { key: 'repo', label: 'Repo', description: 'owner/repo' },
  { key: 'title', label: 'Title', description: 'The pull request title' },
  { key: 'head', label: 'Branch', description: 'The branch being merged' },
  { key: 'base', label: 'Base branch', description: 'The branch it merges into' },
  { key: 'author', label: 'Author', description: 'Who opened it' },
  { key: 'url', label: 'Link', description: 'Link to the pull request' },
]

/** A pull request's fields, as a template names them. */
export type ReviewVars = Record<ReviewVar['key'], string>

/** The message a review session opens with, unless the person wrote their own (Settings › Code
 * review). */
export const DEFAULT_REVIEW_TEMPLATE = [
  'Review PR #{number} in {repo}: {title} ({head} → {base}).',
  'See the changes with `gh pr checkout {number}` and `gh pr diff {number}`.',
  'Look for bugs and missing tests first, then anything unclear. Give a file and line for each point.',
  "Don't change code or post to GitHub. Finish with: approve, request changes, or comment.",
].join('\n')

/** A pull request to show a template on. */
export const REVIEW_SAMPLE: ReviewVars = {
  number: '412',
  repo: 'bookr/core',
  title: 'feat(calendar): bulk reschedule for vendors',
  head: 'feature/bulk-reschedule',
  base: 'develop',
  author: 'marta',
  url: 'https://github.com/bookr/core/pull/412',
}

const PLACEHOLDER = /\{(number|repo|title|head|base|author|url)\}/g

/** `template` with its fields filled in; anything else in braces is left as written. */
export function renderReviewTemplate(template: string, vars: ReviewVars): string {
  return template.replace(PLACEHOLDER, (_, key: ReviewVar['key']) => vars[key])
}

/** A pull request's fields, for the template. */
export function reviewVarsOf(
  repo: string,
  pull: Pick<PullRequestSummary, 'number' | 'title' | 'head' | 'base' | 'author' | 'url'>,
): ReviewVars {
  return {
    number: String(pull.number),
    repo,
    title: pull.title,
    head: pull.head,
    base: pull.base,
    author: pull.author,
    url: pull.url,
  }
}

/** The first message of a chat opened to review a pull request: the person's template when they
 * wrote one, else Soromi's own, filled in for the pull request. */
export function reviewPrompt(
  repo: string,
  pull: Pick<PullRequestSummary, 'number' | 'title' | 'head' | 'base' | 'author' | 'url'>,
  template?: string | null,
): string {
  const chosen = template?.trim() ? template : DEFAULT_REVIEW_TEMPLATE
  return renderReviewTemplate(chosen, reviewVarsOf(repo, pull))
}

/**
 * GitHub's own picture markup in a body (`<img src="…" alt="…">`, as a pasted screenshot comes),
 * as markdown, so a renderer that shows no raw HTML still shows the picture.
 */
export function githubMarkdown(body: string): string {
  return body.replace(/<img\b([^>]*?)\/?>/gi, (tag, attrs: string) => {
    const src = /\bsrc\s*=\s*["']([^"']+)["']/i.exec(attrs)?.[1]
    if (!src) return tag
    const alt = /\balt\s*=\s*["']([^"']*)["']/i.exec(attrs)?.[1] ?? ''
    return `![${alt.replace(/[[\]]/g, '')}](${src})`
  })
}
