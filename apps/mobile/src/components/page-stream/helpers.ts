//Type
import type { StreamMessage } from './types'

/** A picture to draw, as script for the web view to run. */
export const drawCall = (seq: number, data: string, width: number, height: number): string =>
  `window.__stream&&window.__stream.draw(${seq},${JSON.stringify(data)},${width},${height});true;`

const isNumber = (value: unknown): value is number => typeof value === 'number'

/** What the page said, or `null` for anything that is not one of its messages. */
export const parseStreamMessage = (data: string): StreamMessage | null => {
  try {
    const message: unknown = JSON.parse(data)
    if (typeof message !== 'object' || message === null) return null
    const value = message as Record<string, unknown>
    if (value.type === 'drawn' && isNumber(value.seq)) return { type: 'drawn', seq: value.seq }
    if (
      value.type === 'size' &&
      isNumber(value.width) &&
      isNumber(value.height) &&
      isNumber(value.scale)
    ) {
      return { type: 'size', width: value.width, height: value.height, scale: value.scale }
    }
    if (value.type === 'tap' && isNumber(value.x) && isNumber(value.y)) {
      return { type: 'tap', x: value.x, y: value.y }
    }
    if (
      value.type === 'wheel' &&
      isNumber(value.x) &&
      isNumber(value.y) &&
      isNumber(value.dx) &&
      isNumber(value.dy)
    ) {
      return { type: 'wheel', x: value.x, y: value.y, dx: value.dx, dy: value.dy }
    }

    return null
  } catch {
    return null
  }
}
