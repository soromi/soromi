//Type
import type { WorkingMarkConfig } from './types'

/** Nine pixels, a spark stepping around the outer ring, clockwise from the top left. */
export const WORKING_MARK: WorkingMarkConfig = {
  duration: 960,
  phases: [0, 0.125, 0.25, 0.875, null, 0.375, 0.75, 0.625, 0.5],
  levels: [1, 0.7, 0.42, 0.25, 0.18, 0.18, 0.18, 0.18],
  middle: 0.35,
  still: 0.7,
}
