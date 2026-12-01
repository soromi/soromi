//Constants
import { BROWSER } from './constants/browser'

//Type
import type { BrowserViewport, PageStreamSize } from './types'

/**
 * The page's size for the room there is: as many of its pixels as the screen has points, sharp at
 * the screen's own scale, laid out as a phone's browser would on anything phone-sized.
 */
export const toViewport = (room: PageStreamSize): BrowserViewport => ({
  width: Math.round(room.width),
  height: Math.round(room.height),
  scale: Math.round(room.scale * 100),
  mobile: room.width <= BROWSER.phoneUpTo,
})
