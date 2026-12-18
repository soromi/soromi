//Components
import { Sheet } from '@/components'

//Components
import { UsageList } from './list'

//Constants
import { USAGE } from '../constants/usage'

//Type
import type { UsageSheetProps } from '../types'

/** Usage over the chat, from the line under its box. */
export const UsageSheet = (props: UsageSheetProps) => (
  <Sheet visible={props.visible} title={USAGE.title} onClose={props.onClose}>
    <UsageList bare logins={props.logins} now={props.now} />
  </Sheet>
)
