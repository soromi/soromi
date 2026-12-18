import { expect, test } from 'vitest'

import { getOffset } from './helpers'

test('a row that fits stays where it is', () => {
  expect(getOffset({ x: 200, width: 80 }, 300, 300)).toBe(0)
  expect(getOffset(undefined, 300, 500)).toBe(0)
})

test('one that does not is scrolled to its choice, within its ends', () => {
  expect(getOffset({ x: 0, width: 80 }, 300, 500)).toBe(0)
  expect(getOffset({ x: 210, width: 80 }, 300, 500)).toBe(100)
  expect(getOffset({ x: 420, width: 80 }, 300, 500)).toBe(200)
})
