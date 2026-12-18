import type { ReactNode } from 'react'
import type { ModalProps } from 'react-native'

export type Props = {
  visible: boolean
  /** What is being chosen. */
  title: string
  /** Asked for by a tap outside the sheet, and by the system's back gesture. */
  onClose: () => void
  children: ReactNode
}

export type SheetConfig = {
  /** For a screen reader: what a tap outside the sheet does. */
  dismiss: string
  /** Which ways up the sheet may be shown: every way the app itself may be. */
  orientations: NonNullable<ModalProps['supportedOrientations']>
  /** How long it takes to come up and to leave, in milliseconds, and from how far below. */
  enterMs: number
  leaveMs: number
  rise: number
}
