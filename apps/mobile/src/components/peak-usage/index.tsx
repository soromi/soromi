import { usageLevel } from '@soromi/core'

//Components
import { Text } from '../text'

//Constants
import { PEAK_USAGE } from './constants'

//Type
import type { Props } from './types'

/** How full a plan's usage window is, in the colour that says how close it is to its limit. */
export const PeakUsage = (props: Props) => (
  <Text variant="captionSemiBold" tone={PEAK_USAGE.tones[usageLevel(props.percent)]}>
    {`${props.percent}%`}
  </Text>
)
