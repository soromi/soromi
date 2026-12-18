import { expect, test } from 'vitest'

import { toRepoChoices } from './helpers'

test("a workspace's repositories are offered by their folder's name", () => {
  expect(toRepoChoices(['', 'apps/web'])).toEqual([
    { folder: '', label: 'root' },
    { folder: 'apps/web', label: 'web' },
  ])
})
