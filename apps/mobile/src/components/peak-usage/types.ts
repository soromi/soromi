import type { UsageLevel } from '@soromi/core'

//Config
import type { TextTone } from '@/config/theme'

export type Props = {
  percent: number
}

export type PeakUsageConfig = {
  /** The colour of a percent, by how full its window is. */
  tones: Record<UsageLevel, TextTone>
}
