import { runningFor, sessionLabel } from '@soromi/core'
import { useCallback } from 'react'

//Components
import { Option, StatusDot } from '@/components'

//Helpers
import { getSessionDetail } from '../helpers'

//Type
import type { RunningRowProps } from '../types'

/** One session at work: its name, what it is doing and for how long, and its workspace. */
export const RunningRow = (props: RunningRowProps) => {
  const session = props.found.session
  const onOpen = props.onOpen
  const since = session.updated

  const handleSelect = useCallback((id: string) => onOpen(id), [onOpen])

  const parts = [props.found.workspace, getSessionDetail(session, 'thinking')]
  if (since !== undefined) parts.push(runningFor(since, Math.floor(props.now)))

  return (
    <Option
      value={session.id}
      label={sessionLabel(session, props.peers)}
      hint={parts.join(' · ')}
      leading={<StatusDot status="thinking" />}
      onSelect={handleSelect}
    />
  )
}
