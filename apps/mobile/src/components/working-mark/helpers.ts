//Type
import type { PixelSteps } from './types'

/** So two steps are told apart without a fade between them. */
const EDGE = 0.0001

/**
 * A pixel's opacity over one lap, as points to run between: it lights at `phase` and goes through
 * `levels`, an equal part of the lap each, holding every one of them until the next.
 */
export const getPixelSteps = (phase: number, levels: number[]): PixelSteps => {
  const count = levels.length
  const first = Math.round(phase * count)
  const inputRange: number[] = []
  const outputRange: number[] = []
  for (let step = 0; step < count; step += 1) {
    const level = levels[(step - first + count) % count]
    inputRange.push(step / count, (step + 1) / count - (step === count - 1 ? 0 : EDGE))
    outputRange.push(level, level)
  }

  return { inputRange, outputRange }
}
