//Type
import type { Place } from './types'

/**
 * How far a row is scrolled to have a choice in its middle, or as near as its ends let it be;
 * nothing while the row fits, or is not laid out yet.
 */
export const getOffset = (place: Place | undefined, row: number, content: number): number =>
  place && content > row
    ? Math.min(content - row, Math.max(0, place.x + place.width / 2 - row / 2))
    : 0
