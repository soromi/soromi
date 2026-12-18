import { expect, test } from 'vitest'

import { toViewport } from './helpers'

test('a page is laid out for the room there is, at the screen’s scale', () => {
  expect(toViewport({ width: 411.4, height: 700.2, scale: 1.75 })).toEqual({
    width: 411,
    height: 700,
    scale: 175,
    mobile: true,
  })
})

test('a dense screen is not asked every pixel it has', () => {
  expect(toViewport({ width: 390, height: 700, scale: 3 }).scale).toBe(200)
})

test('a tablet’s room gets a computer’s layout', () => {
  expect(toViewport({ width: 1024, height: 700, scale: 2 }).mobile).toBe(false)
  expect(toViewport({ width: 767, height: 700, scale: 2 }).mobile).toBe(true)
})
