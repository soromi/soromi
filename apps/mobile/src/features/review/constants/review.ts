//Type
import type { ReviewConfig } from '../types'

export const REVIEW: ReviewConfig = {
  title: 'Code review',
  separator: ' · ',
  search: 'Search, #number or a PR link',
  clear: 'Clear the search',
  refresh: 'Ask GitHub again',
  loading: 'Asking GitHub…',
  groups: { review: 'info', action: 'danger', waiting: 'warn', ready: 'action' },
  tones: { quiet: 'muted', bad: 'danger', info: 'info', warn: 'warn', good: 'action' },
  open: 'Shows its pull requests',
  fold: 'Hides its pull requests',
  empty: {
    title: 'All caught up',
    hint: (repo) => `No pull requests waiting${repo ? ` in ${repo}` : ''}.`,
    field: { width: 220, height: 90 },
    none: (query) => `No pull request matches “${query}”.`,
    open: (number) => `Open #${number}`,
  },
  arrow: ' ← ',
  detail: {
    wants: (author) => `${author} wants to merge into`,
    files: (count) => `${count} ${count === 1 ? 'file' : 'files'}`,
    review: 'Review in a session',
    github: 'Open on GitHub',
    description: 'Description',
    noDescription: 'No description.',
    comments: (count) => `Comments · ${count}`,
    noComments: 'No comments yet.',
  },
  verdicts: {
    approved: { label: 'Approved', tone: 'action' },
    'changes-requested': { label: 'Changes requested', tone: 'danger' },
    reviewed: { label: 'Reviewed', tone: 'muted' },
  },
}
