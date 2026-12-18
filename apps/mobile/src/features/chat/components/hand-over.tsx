import { agentLabel } from '@soromi/core'
import { useCallback, useEffect, useState } from 'react'
import { View } from 'react-native'

//Components
import { Button, Option, Sheet, Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Constants
import { CHAT } from '../constants/chat'

//Hooks
import { useOpenSession } from '@/hooks/use-open-session'
import { useOpened } from '@/hooks/use-opened'

//Services
import { LinkService } from '@/services/link'

//Type
import type { HandOverProps } from '../types'

/**
 * Hands a chat's conversation over to another of the workspace's accounts for the same agent:
 * where to, and whether this chat moves there or stays while a copy opens as a chat of its own.
 * Doing it again later replaces that account's copy with the latest.
 */
export const HandOverSheet = (props: HandOverProps) => {
  const styles = useThemedStyles(makeStyles)
  const copy = CHAT.handOver
  const visible = props.visible
  const session = props.session
  const onClose = props.onClose
  const first = props.options[0]?.account
  const [to, setTo] = useState(first)
  const [keep, setKeep] = useState(false)
  const open = useOpenSession()
  const ask = useOpened(props.workspace, open)

  // Each opening starts from the first other account, moving.
  useEffect(() => {
    if (!visible) return
    setTo(first)
    setKeep(false)
  }, [visible, first])

  const chosen = props.options.find((option) => option.account === to)
  const name = chosen?.accountLabel ?? ''

  const handleKeep = useCallback((value: string) => setKeep(value === 'stays'), [])

  const handleConfirm = useCallback(() => {
    onClose()
    if (!to) return
    const message = { type: 'hand-over-session', session, account: to, keep } as const
    // A copy is a session of its own, to go to; one that moves is this one.
    if (keep) ask(message)
    else LinkService.send(message)
  }, [onClose, to, session, keep, ask])

  return (
    <Sheet visible={visible} title={copy.title} onClose={onClose}>
      <Text variant="bodySm" tone="body" style={styles.text}>
        {copy.about(agentLabel(props.agent), props.account)}
      </Text>
      <Text variant="label" tone="muted" style={styles.heading}>
        {copy.to}
      </Text>
      {props.options.map((option) => (
        <Option
          key={option.account}
          value={option.account ?? ''}
          label={option.accountLabel}
          selected={option.account === to}
          onSelect={setTo}
        />
      ))}
      <Text variant="label" tone="muted" style={styles.heading}>
        {copy.chat}
      </Text>
      <Option
        value="moves"
        label={copy.moves.label}
        hint={copy.moves.hint(name)}
        selected={!keep}
        onSelect={handleKeep}
      />
      <Option
        value="stays"
        label={copy.stays.label}
        hint={copy.stays.hint(name)}
        selected={keep}
        onSelect={handleKeep}
      />
      <View style={styles.confirm}>
        <Button label={copy.confirm} disabled={!to} onPress={handleConfirm} />
      </View>
    </Sheet>
  )
}

const makeStyles = defineStyles((theme) => ({
  text: { paddingHorizontal: theme.spacing.md },
  heading: {
    paddingHorizontal: theme.spacing.md,
    paddingTop: theme.spacing.md,
    paddingBottom: theme.spacing.xs,
  },
  confirm: { padding: theme.spacing.md },
}))
