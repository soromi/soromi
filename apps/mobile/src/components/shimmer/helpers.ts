//Constants
import { SHIMMER } from './constants'

/**
 * How bright a letter is over one sweep, as points to run between: the light comes to each in
 * turn, the first at the start, the last just before the end.
 */
export const getLetterGlow = (index: number, count: number) => {
  const half = SHIMMER.width / 2
  const peak = half + (count <= 1 ? 0.5 : index / (count - 1)) * (1 - SHIMMER.width)

  return {
    inputRange: [peak - half, peak, peak + half],
    outputRange: [SHIMMER.dim, 1, SHIMMER.dim],
    extrapolate: 'clamp' as const,
  }
}
