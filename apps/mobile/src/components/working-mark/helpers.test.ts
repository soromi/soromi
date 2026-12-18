import { expect, test } from 'vitest'

import { WORKING_MARK } from './constants'
import { getPixelSteps } from './helpers'

test('a pixel is brightest when the spark is on it, and only then', () => {
  for (const phase of WORKING_MARK.phases) {
    if (phase === null) continue
    const { inputRange, outputRange } = getPixelSteps(phase, WORKING_MARK.levels)
    const lit = outputRange.flatMap((level, index) => (level === 1 ? [inputRange[index]] : []))
    expect(lit).toHaveLength(2)
    expect(lit[0]).toBeCloseTo(phase)
  }
})

test('the points run forward from 0 to 1', () => {
  const { inputRange } = getPixelSteps(0.5, WORKING_MARK.levels)
  expect(inputRange[0]).toBe(0)
  expect(inputRange.at(-1)).toBe(1)
  expect(inputRange.every((point, at) => at === 0 || point > inputRange[at - 1])).toBe(true)
})
