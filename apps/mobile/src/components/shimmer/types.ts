import type { TypographyVariant } from '@/config/theme/tokens'

export type Props = {
  text: string
  variant?: TypographyVariant
}

export type ShimmerConfig = {
  /** One sweep, in milliseconds. */
  duration: number
  /** How much of the lap a letter is lit for, and how dim it is otherwise. */
  width: number
  dim: number
}
