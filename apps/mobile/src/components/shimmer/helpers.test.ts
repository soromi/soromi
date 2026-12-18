import { expect, test } from 'vitest'

import { getLetterGlow } from './helpers'

test('the light passes the letters in order, within one sweep', () => {
  const peaks = [0, 1, 2, 3].map((index) => getLetterGlow(index, 4).inputRange[1])
  expect([...peaks].sort((a, b) => a - b)).toEqual(peaks)
  for (const index of [0, 3]) {
    const { inputRange } = getLetterGlow(index, 4)
    expect(inputRange[0]).toBeGreaterThanOrEqual(0)
    expect(inputRange[2]).toBeLessThanOrEqual(1.0001)
  }
})

test('a single letter is lit halfway', () => {
  expect(getLetterGlow(0, 1).inputRange[1]).toBeCloseTo(0.5)
})
