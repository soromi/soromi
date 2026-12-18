import type { PageStreamSize } from '@/components'
import type { BrowserTab } from '@soromi/protocol'

export type BrowserTabsProps = {
  workspace: string
}

export type BrowserTabChipProps = {
  tab: BrowserTab
  active: boolean
  onSelect: (id: string) => void
  onClose: (id: string) => void
}

export type BrowserPaneProps = {
  tab: BrowserTab
}

export type BrowserStartProps = {
  /** Why the last tab asked for could not open, if it could not. */
  failure?: string
  onOpen: (url: string) => void
}

export type TypeBarProps = {
  tab: string
}

export type TypeKeyProps = {
  item: BrowserKey
  onPress: (key: string) => void
}

export type PortRowProps = {
  port: number
  process?: string
  onOpen: (url: string) => void
}

/** A key the phone's keyboard does not send to a page by itself, by its name on the page. */
export type BrowserKey = {
  key: string
  label: string
  /** For a screen reader: the label is only a mark. */
  hint: string
}

/** What a stream is asked to be, for the room there is (`BrowserWatch`). */
export type BrowserViewport = {
  width: number
  height: number
  scale: number
  mobile: boolean
}

export type BrowserConfig = {
  off: string
  empty: string
  open: { new: string; close: string; back: string; forward: string; reload: string; stop: string }
  address: { label: string; placeholder: string }
  ports: { title: string; none: string; localhost: string }
  type: { toggle: string; placeholder: string; send: string; keys: BrowserKey[] }
  retry: string
  /** Wider than this a page is laid out as a computer's, not a phone's. */
  phoneUpTo: number
  /** The most of the page's pixels asked for to a point of the screen. A denser screen's own
   * would more than double what every frame weighs, for a sharpness a moving picture does not show. */
  sharpest: number
  /** How long the room must hold still before the page is laid out for it: a keyboard coming up
   * changes it several times on the way. */
  settleMs: number
  /** How often the ports are looked at again while they are on screen. */
  portsEveryMs: number
}

export type { PageStreamSize }
