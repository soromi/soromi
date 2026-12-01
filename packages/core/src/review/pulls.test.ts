import type { PullRequestSummary } from '@soromi/protocol'
import { expect, test } from 'vitest'

import {
  DEFAULT_REVIEW_TEMPLATE,
  REVIEW_SAMPLE,
  githubMarkdown,
  groupPullRequests,
  pullGroupOf,
  pullNumberOf,
  pullsNeedingMe,
  renderReviewTemplate,
  repoNameOf,
  reviewPrompt,
  searchPullRequests,
} from './pulls'

const pull = (number: number, overrides: Partial<PullRequestSummary> = {}): PullRequestSummary => ({
  number,
  title: `PR ${number}`,
  url: `https://github.com/bookr/core/pull/${number}`,
  author: 'marta',
  base: 'develop',
  head: `feature/${number}`,
  additions: 1,
  deletions: 1,
  changedFiles: 1,
  draft: false,
  updatedAt: number,
  review: 'review-required',
  checks: 'passing',
  merge: 'mergeable',
  reviewRequested: false,
  mine: true,
  ...overrides,
})

test('a pull request sits where what it needs from the person puts it', () => {
  expect(pullGroupOf(pull(1, { mine: false, reviewRequested: true }))).toBe('review')
  expect(pullGroupOf(pull(2, { checks: 'failing' }))).toBe('action')
  expect(pullGroupOf(pull(3, { review: 'changes-requested' }))).toBe('action')
  expect(pullGroupOf(pull(4, { merge: 'conflicting' }))).toBe('action')
  expect(pullGroupOf(pull(5, { review: 'approved' }))).toBe('ready')
  expect(pullGroupOf(pull(6, { review: 'approved', checks: 'none' }))).toBe('ready')
  expect(pullGroupOf(pull(7, { review: 'approved', checks: 'pending' }))).toBe('waiting')
  expect(pullGroupOf(pull(8, { review: 'approved', draft: true }))).toBe('waiting')
  expect(pullGroupOf(pull(9))).toBe('waiting')
  // Stuck comes before approved: a conflict on an approved one still needs the person.
  expect(pullGroupOf(pull(10, { review: 'approved', merge: 'conflicting' }))).toBe('action')
})

test('groups come in order, each most recently changed first, and the empty ones are left out', () => {
  const groups = groupPullRequests([
    pull(1, { updatedAt: 10 }),
    pull(2, { updatedAt: 30, review: 'approved' }),
    pull(3, { updatedAt: 20 }),
    pull(4, { updatedAt: 5, mine: false, reviewRequested: true }),
  ])

  expect(groups.map((g) => [g.id, g.pulls.map((p) => p.number)])).toEqual([
    ['review', [4]],
    ['waiting', [3, 1]],
    ['ready', [2]],
  ])
  expect(groupPullRequests([])).toEqual([])
})

test('the badge counts what is to review and what is stuck', () => {
  expect(
    pullsNeedingMe([
      pull(1, { mine: false, reviewRequested: true }),
      pull(2, { checks: 'failing' }),
      pull(3),
      pull(4, { review: 'approved' }),
    ]),
  ).toBe(2)
})

test('a query names a number as a number, with a hash, or in a link', () => {
  expect(pullNumberOf('412')).toBe(412)
  expect(pullNumberOf(' #412 ')).toBe(412)
  expect(pullNumberOf('https://github.com/bookr/core/pull/412')).toBe(412)
  expect(pullNumberOf('https://github.com/bookr/core/pull/412/files?diff=split')).toBe(412)
  expect(pullNumberOf('reschedule')).toBeNull()
  expect(pullNumberOf('https://github.com/bookr/core/issues/412')).toBeNull()
})

test('a search finds by number or link, else by title, branch, ticket or author', () => {
  const pulls = [
    pull(412, { title: 'feat(calendar): bulk reschedule', ticket: 'BKR-118' }),
    pull(409, { title: 'feat(api): customer tags', head: 'feature/tags', author: 'dan' }),
  ]
  const numbers = (found: PullRequestSummary[]) => found.map((p) => p.number)

  expect(numbers(searchPullRequests(pulls, '#409'))).toEqual([409])
  expect(numbers(searchPullRequests(pulls, 'https://github.com/bookr/core/pull/412'))).toEqual([
    412,
  ])
  expect(numbers(searchPullRequests(pulls, 'Reschedule'))).toEqual([412])
  expect(numbers(searchPullRequests(pulls, 'feature/tags'))).toEqual([409])
  expect(numbers(searchPullRequests(pulls, 'bkr-118'))).toEqual([412])
  expect(numbers(searchPullRequests(pulls, 'dan'))).toEqual([409])
  expect(numbers(searchPullRequests(pulls, '  '))).toEqual([412, 409])
  expect(searchPullRequests(pulls, '999')).toEqual([])
})

test('a repository goes by its own name, and a review opens with what to do', () => {
  expect(repoNameOf('bookr/core')).toBe('core')
  expect(repoNameOf('core')).toBe('core')
  const prompt = reviewPrompt('bookr/core', pull(412, { title: 'feat: x' }))
  expect(prompt).toContain('Review PR #412 in bookr/core: feat: x (feature/412 → develop).')
  expect(prompt).toContain('gh pr checkout 412')
  expect(prompt).toContain("Don't change code or post to GitHub")
})

test("a template of the person's own is filled in, and a blank one means Soromi's", () => {
  expect(reviewPrompt('bookr/core', pull(1), 'Look at {url} by {author} {nope}')).toBe(
    'Look at https://github.com/bookr/core/pull/1 by marta {nope}',
  )
  expect(reviewPrompt('bookr/core', pull(1), '  ')).toContain('Review PR #1 in bookr/core')
  expect(reviewPrompt('bookr/core', pull(1), null)).toBe(reviewPrompt('bookr/core', pull(1)))
  expect(renderReviewTemplate(DEFAULT_REVIEW_TEMPLATE, REVIEW_SAMPLE)).toContain(
    'Review PR #412 in bookr/core: feat(calendar): bulk reschedule for vendors (feature/bulk-reschedule → develop).',
  )
  expect(renderReviewTemplate('{title}: {title}', REVIEW_SAMPLE)).toBe(
    `${REVIEW_SAMPLE.title}: ${REVIEW_SAMPLE.title}`,
  )
})

test("GitHub's picture tags in a body become markdown pictures", () => {
  expect(
    githubMarkdown(
      'Before <img width="1200" alt="Screenshot 2026-11-30" src="https://github.com/user-attachments/assets/abc" /> after',
    ),
  ).toBe('Before ![Screenshot 2026-11-30](https://github.com/user-attachments/assets/abc) after')
  expect(githubMarkdown('<img src="https://x/y.png">')).toBe('![](https://x/y.png)')
  expect(githubMarkdown('<img alt="no source">')).toBe('<img alt="no source">')
  expect(githubMarkdown('plain **text**')).toBe('plain **text**')
})
