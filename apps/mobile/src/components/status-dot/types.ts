import type { Status } from '@soromi/protocol'

export type Props = {
  status: Status
}

export type StatusDotConfig = {
  /** The statuses whose dot pulses: something is going on, or waits on the person. */
  pulsing: Status[]
  /** One pulse, in milliseconds, and how it runs: the ring around the dot grows and fades. */
  duration: number
  scale: number
  opacity: number
}
