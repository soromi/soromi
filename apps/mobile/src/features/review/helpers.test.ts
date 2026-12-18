import { expect, test } from 'vitest'

import { getPullName, getTicket, toPullNumber, toRemarks, toSections } from './helpers'

//Type
import type { PullRequestSummary } from '@soromi/protocol'

const pull = (number: number, extra: Partial<PullRequestSummary> = {}): PullRequestSummary => ({
  number,
  title: `PR ${number}`,
  url: `https://github.com/acme/core/pull/${number}`,
  author: 'sam',
  base: 'main',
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
  ...extra,
})

test('a folded group keeps its heading and lists nothing', () => {
  const pulls = [pull(1, { mine: false, reviewRequested: true }), pull(2, { checks: 'failing' })]
  const sections = toSections(pulls, { review: true })

  expect(sections.map((one) => [one.id, one.open, one.data.length])).toEqual([
    ['review', false, 0],
    ['action', true, 1],
  ])
  expect(sections[0].pulls).toHaveLength(1)
})

test('a pull request is named by its repository and number', () => {
  expect(getPullName('acme/core', 412)).toBe('core#412')
  expect(getPullName(null, 412)).toBe('#412')
  expect(getTicket(pull(1))).toBe('')
  expect(getTicket(pull(1, { ticket: 'ACM-1' }))).toBe(' · via ACM-1')
})

test('a route carries a number, or nothing that is one', () => {
  expect(toPullNumber('412')).toBe(412)
  expect(toPullNumber('-1')).toBe(0)
  expect(toPullNumber(undefined)).toBe(0)
})

test('remarks by the same person at the same time are told apart', () => {
  const comment = { author: 'sam', body: 'x', createdAt: 1, kind: 'comment' as const }
  const keys = toRemarks([comment, comment] as never).map((one) => one.key)
  expect(new Set(keys).size).toBe(2)
})
