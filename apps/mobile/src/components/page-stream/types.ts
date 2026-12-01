import type { RefObject } from 'react'

/** What the app can ask of a stream on screen. */
export type PageStreamHandle = {
  /** Draws a picture of the page: a base64 JPEG, of a page this many of its own pixels in size. */
  draw: (seq: number, data: string, width: number, height: number) => void
}

/** The room there is to show a page in. */
export type PageStreamSize = {
  width: number
  height: number
  /** The screen's pixels per point. */
  scale: number
}

/** What a touch on the stream means on the page, in that page's pixels. */
export type PageStreamTouch =
  | { kind: 'tap'; x: number; y: number }
  | { kind: 'wheel'; x: number; y: number; dx: number; dy: number }

export type Props = {
  /** Filled with the handle while the stream is up. */
  streamRef: RefObject<PageStreamHandle | null>
  /** Whether touches do anything. One that only watches is not told of them. */
  driving: boolean
  /** The room for the page, when it is known and whenever it changes. */
  onSize: (size: PageStreamSize) => void
  /** A picture was drawn (or passed over for a newer one): the next can be sent. */
  onDrawn: (seq: number) => void
  onTouch: (touch: PageStreamTouch) => void
}

/** What the page says to the app. */
export type StreamMessage =
  | ({ type: 'size' } & PageStreamSize)
  | { type: 'drawn'; seq: number }
  | ({ type: 'tap' } & { x: number; y: number })
  | ({ type: 'wheel' } & { x: number; y: number; dx: number; dy: number })
