import { useCallback, useEffect, useState } from 'react'
import { View } from 'react-native'

//Components
import { Button, Input, Sheet, Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Constants
import { CHAT } from '../constants/chat'

//Services
import { LinkService } from '@/services/link'

//Type
import type { QueueEditProps } from '../types'

/**
 * A queued message edited where it is: it keeps its place in the queue and its pictures. A long
 * one's whole text is asked of the computer first, since the queue shows only its start. One that
 * goes out meanwhile says so, and keeps what was typed until the sheet is closed.
 */
export const QueueEdit = (props: QueueEditProps) => {
  const styles = useThemedStyles(makeStyles)
  const session = props.session
  const turn = props.turn
  const onClose = props.onClose
  const [draft, setDraft] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!turn) return
    setDraft(turn.text)
    if (!turn.cut) {
      setLoading(false)
      return
    }
    setLoading(true)
    const stop = LinkService.onMessage((message) => {
      if (message.type !== 'queued-text' || message.session !== session || message.id !== turn.id)
        return
      setDraft(message.text)
      setLoading(false)
    })
    LinkService.send({ type: 'chat-queued-text', session, id: turn.id })

    return stop
  }, [turn, session])

  const files = turn?.files ?? 0
  const empty = !draft.trim() && files === 0
  const gone = props.gone

  const handleSave = useCallback(() => {
    if (!turn || loading || gone || empty) return
    LinkService.send({ type: 'chat-edit-queued', session, id: turn.id, text: draft.trim() })
    onClose()
  }, [turn, loading, gone, empty, session, draft, onClose])

  return (
    <Sheet visible={turn !== null} title={CHAT.queue.editTitle} onClose={onClose}>
      <View style={styles.form}>
        <Input
          autoFocus
          multiline
          value={loading ? CHAT.queue.loading : draft}
          editable={!loading}
          onChangeText={setDraft}
          style={styles.box}
        />
        <Text variant="caption" tone={gone ? 'warn' : 'muted'}>
          {gone ? CHAT.queue.gone : CHAT.queue.editHint}
        </Text>
        <Button label={CHAT.queue.save} disabled={loading || gone || empty} onPress={handleSave} />
      </View>
    </Sheet>
  )
}

const makeStyles = defineStyles((theme) => ({
  form: {
    gap: theme.spacing.sm2,
    paddingHorizontal: theme.spacing.md,
    paddingBottom: theme.spacing.sm,
  },
  box: { minHeight: 96, maxHeight: 220, textAlignVertical: 'top' },
}))
