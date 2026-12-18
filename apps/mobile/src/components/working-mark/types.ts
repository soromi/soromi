export type WorkingMarkConfig = {
  /** One lap of the spark around the ring, in milliseconds. */
  duration: number
  /** Where in the lap each pixel lights, from the top left; the middle one takes no part. */
  phases: Array<number | null>
  /** How bright a pixel is as the spark passes and goes, at each eighth of a lap after it lit. */
  levels: number[]
  /** How bright the middle pixel is, and every other one where the mark stands still. */
  middle: number
  still: number
}

/** One pixel: its opacity at points of the lap. Each holds until the next, as the desktop's does. */
export type PixelSteps = { inputRange: number[]; outputRange: number[] }
