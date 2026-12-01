import { expect, test } from 'vitest'

import { toViewport } from './helpers'

test('a page is laid out for the room there is, at the screen’s scale', () => {
  expect(toViewport({ width: 411.4, height: 700.2, scale: 2.625 })).toEqual({
    width: 411,
    height: 700,
    scale: 263,
    mobile: true,
  })
})

test('a tablet’s room gets a computer’s layout', () => {
  expect(toViewport({ width: 1024, height: 700, scale: 2 }).mobile).toBe(false)
  expect(toViewport({ width: 767, height: 700, scale: 2 }).mobile).toBe(true)
})
