import type { PullGroup, PullGroupId, PullTone } from '@soromi/core'
import type { PullCommentKind, PullRequestComment, PullRequestSummary } from '@soromi/protocol'

//Config
import type { TextTone } from '@/config/theme'

/** A group of pull requests as a section of the list: none listed while it is folded. */
export type PullSection = PullGroup & { open: boolean; data: PullRequestSummary[] }

export type PullListProps = {
  workspace: string
}

export type PullHeadProps = {
  workspace: string
  folder: string
  repos: string[] | undefined
  /** `owner/name`, once GitHub has said. */
  repo: string | undefined
  query: string
  onQuery: (query: string) => void
  onSelect: (folder: string) => void
  onRefresh: () => void
}

export type PullHeadingProps = {
  section: PullSection
  onToggle: (section: PullSection) => void
}

export type PullRowProps = {
  pull: PullRequestSummary
  /** The repository's own name, before the number. */
  repo: string | null
  /** Unix seconds: what its age is counted from. */
  now: number
  onOpen: (number: number) => void
}

export type PullEmptyProps = {
  /** Nothing was listed at all, as against nothing found. */
  caughtUp: boolean
  color: string
  repo: string | null
  query: string
  /** The number what was searched for names, which can be opened whether it is listed or not. */
  asked: number | null
  onOpen: (number: number) => void
}

export type PullDetailProps = {
  workspace: string
  folder: string
  number: number
}

export type PullTopProps = {
  pull: PullRequestSummary
  /** Whether a review can be started: the repository is known. */
  ready: boolean
  onReview: () => void
}

export type CommentProps = {
  comment: PullRequestComment
  now: number
}

export type ReviewConfig = {
  title: string
  /** Between the pieces of a line. */
  separator: string
  search: string
  clear: string
  refresh: string
  loading: string
  /** The colour of each group's square, as a status's. */
  groups: Record<PullGroupId, TextTone>
  /** The colour of what a pull request's chip says. */
  tones: Record<PullTone, TextTone>
  open: string
  fold: string
  empty: {
    title: string
    hint: (repo: string | null) => string
    /** The field of dots over it, in points. */
    field: { width: number; height: number }
    none: (query: string) => string
    open: (number: number) => string
  }
  arrow: string
  detail: {
    wants: (author: string) => string
    files: (count: number) => string
    review: string
    github: string
    description: string
    noDescription: string
    comments: (count: number) => string
    noComments: string
  }
  /** A review's verdict beside its author; a plain comment has none. */
  verdicts: Record<Exclude<PullCommentKind, 'comment'>, { label: string; tone: TextTone }>
}
