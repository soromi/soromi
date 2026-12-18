import { useMemo } from 'react'

//Components
import { ChatRow } from './row'

//Helpers
import { toStreamingRow } from '../helpers'

//State
import { useDaemonStreaming } from '@/states/daemon/daemon.state.hook'

//Type
import type { StreamingProps } from '../types'

/**
 * The reply streaming in, as the conversation's newest message. It follows the text itself, so
 * each piece that arrives draws this again and nothing around it: not the screen, the list or the
 * box.
 */
export const StreamingReply = (props: StreamingProps) => {
  const text = useDaemonStreaming(props.session)

  const row = useMemo(() => toStreamingRow(text), [text])

  return row ? <ChatRow row={row} /> : null
}
