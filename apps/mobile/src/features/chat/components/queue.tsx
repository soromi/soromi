import { useCallback, useState } from 'react'
import { View } from 'react-native'

//Components
import { Icon, Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Components
import { QueueEdit } from './queue-edit'
import { QueuedLine } from './queued-line'

//Helpers
import { getQueueLabel } from '../helpers'

//Type
import type { QueuedTurn } from '@soromi/protocol'
import type { QueueProps } from '../types'

/**
 * The tray's part while messages are queued: written while the agent worked, each goes out
 * as the next turn once the running one ends, in this order. The computer holds them, so the
 * desktop shows the same queue, and they go even with the phone put away.
 */
export const Queue = (props: QueueProps) => {
  const styles = useThemedStyles(makeStyles)
  const queued = props.queued
  const count = queued?.length ?? 0
  // The one being edited, kept while its sheet is open even if it goes out meanwhile.
  const [editing, setEditing] = useState<QueuedTurn | null>(null)
  const gone = editing !== null && !queued?.some((turn) => turn.id === editing.id)

  const handleEdit = useCallback((turn: QueuedTurn) => setEditing(turn), [])
  const handleClose = useCallback(() => setEditing(null), [])

  if (count === 0 && !editing) return null

  return (
    <View style={styles.root}>
      {count > 0 && (
        <View style={styles.title}>
          <Icon name="clock" size={14} tone="muted" />
          <Text variant="caption" tone="muted" style={styles.label}>
            {getQueueLabel(count, props.paused)}
          </Text>
        </View>
      )}
      {queued?.map((turn) => (
        <QueuedLine
          key={turn.id}
          session={props.session}
          turn={turn}
          enabled={props.enabled}
          onEdit={handleEdit}
        />
      ))}
      <QueueEdit session={props.session} turn={editing} gone={gone} onClose={handleClose} />
    </View>
  )
}

const makeStyles = defineStyles((theme) => ({
  root: {
    gap: theme.spacing.xxs,
    paddingLeft: theme.spacing.sm2,
    paddingRight: theme.spacing.xs,
    paddingVertical: theme.spacing.sm,
  },
  title: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs },
  label: { flex: 1 },
}))
