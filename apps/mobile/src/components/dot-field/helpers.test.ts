import { expect, test } from 'vitest'

import { isDue, toRgb } from './helpers'

test('a colour is taken apart for the shader', () => {
  expect(toRgb('#ff0000')).toEqual([1, 0, 0])
  expect(toRgb('#3ECF8E').map((part) => Math.round(part * 255))).toEqual([62, 207, 142])
})

test('what is not a colour is drawn in white', () => {
  expect(toRgb('transparent')).toEqual([1, 1, 1])
  expect(toRgb('#fff')).toEqual([1, 1, 1])
})

test('a frame is drawn at half the screen rate', () => {
  expect(isDue(1016, 1000)).toBe(false)
  expect(isDue(1033, 1000)).toBe(true)
})
