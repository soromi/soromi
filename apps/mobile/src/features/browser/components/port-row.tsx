import { useCallback } from 'react'

//Components
import { ActionRow, Text } from '@/components'

//Constants
import { BROWSER } from '../constants/browser'

//Type
import type { PortRowProps } from '../types'

/** A port something listens on, which a tap opens. */
export const PortRow = (props: PortRowProps) => {
  const port = props.port
  const onOpen = props.onOpen

  const handleOpen = useCallback(() => onOpen(`http://localhost:${port}`), [onOpen, port])

  return (
    <ActionRow
      tone="body"
      icon="globe"
      label={`${BROWSER.ports.localhost}${port}`}
      trailing={
        props.process ? (
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {props.process}
          </Text>
        ) : undefined
      }
      onPress={handleOpen}
    />
  )
}
