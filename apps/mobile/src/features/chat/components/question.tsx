import { useCallback, useMemo, useState } from 'react'
import { Linking, View } from 'react-native'

//Components
import { Button, StatusDot, Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Components
import { QuestionField } from './question-field'

//Constants
import { CHAT } from '../constants/chat'

//Helpers
import { getFormValues, getLoneBox, isFormMissing } from '../helpers'

//Services
import { LinkService } from '@/services/link'

//Type
import type { QuestionProps } from '../types'

/**
 * The tray's part for an MCP server asking for input in the middle of a turn: what it asks, and
 * the form it wants filled in or the page to open. A plain yes or no is answered by its buttons
 * alone. The agent waits until it is answered, from here or any other device.
 */
export const ServerQuestion = (props: QuestionProps) => {
  const styles = useThemedStyles(makeStyles)
  const session = props.session
  const id = props.approval.id
  const form = props.approval.form
  const fields = useMemo(() => form?.fields ?? [], [form])
  const url = form?.url
  const lone = getLoneBox(fields)
  const [values, setValues] = useState(() => getFormValues(fields))
  const missing = isFormMissing(fields, values)

  const handleChange = useCallback(
    (name: string, value: string) => setValues((held) => ({ ...held, [name]: value })),
    [],
  )

  const handleAccept = useCallback(() => {
    const answer = lone ? { [lone.name]: 'true' } : values
    LinkService.send({ type: 'chat-approval-response', session, id, allow: true, values: answer })
  }, [lone, values, session, id])

  const handleDecline = useCallback(
    () => LinkService.send({ type: 'chat-approval-response', session, id, allow: false }),
    [session, id],
  )

  const handleOpen = useCallback(() => {
    if (url) void Linking.openURL(url)
  }, [url])

  if (!form) return null

  return (
    <View style={styles.root}>
      <View style={styles.title}>
        <StatusDot status="waiting-input" />
        <Text variant="bodySmSemiBold" style={styles.lead}>
          {CHAT.question.asks(props.approval.name)}
        </Text>
      </View>
      {form.message !== '' && (
        <Text variant="bodySm" tone="body">
          {form.message}
        </Text>
      )}
      {lone?.description && (
        <Text variant="mono" tone="body" numberOfLines={CHAT.question.detailLines}>
          {lone.description}
        </Text>
      )}
      {!lone &&
        fields.map((field) => (
          <QuestionField
            key={field.name}
            field={field}
            value={values[field.name] ?? ''}
            enabled={props.enabled}
            onChange={handleChange}
          />
        ))}
      {url && (
        <Button size="sm" variant="secondary" label={CHAT.question.openPage} onPress={handleOpen} />
      )}
      <View style={styles.actions}>
        <Button
          size="sm"
          variant="secondary"
          label={CHAT.question.decline}
          disabled={!props.enabled}
          onPress={handleDecline}
        />
        <Button
          size="sm"
          label={
            lone
              ? (lone.title ?? CHAT.question.accept)
              : url
                ? CHAT.question.done
                : CHAT.question.accept
          }
          disabled={!props.enabled || missing}
          onPress={handleAccept}
        />
      </View>
    </View>
  )
}

const makeStyles = defineStyles((theme) => ({
  root: { gap: theme.spacing.sm, padding: theme.spacing.sm2 },
  title: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm2 },
  lead: { flex: 1 },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: theme.spacing.sm,
    marginTop: theme.spacing.xs,
  },
}))
