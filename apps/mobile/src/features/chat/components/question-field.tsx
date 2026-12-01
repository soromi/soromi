import { useCallback } from 'react'
import { View } from 'react-native'

//Components
import { Input, Option, Switch, Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Constants
import { CHAT } from '../constants/chat'

//Type
import type { QuestionFieldProps } from '../types'

/**
 * One field of an MCP server's form, filled in the way its kind asks: a switch for a box to check,
 * the choices to pick one of, or a text box (numeric for a number).
 */
export const QuestionField = (props: QuestionFieldProps) => {
  const styles = useThemedStyles(makeStyles)
  const field = props.field
  const name = field.name
  const onChange = props.onChange
  const label = field.title ?? field.name

  const handleText = useCallback((value: string) => onChange(name, value), [onChange, name])
  const handleSwitch = useCallback(
    (on: boolean) => onChange(name, on ? 'true' : 'false'),
    [onChange, name],
  )

  if (field.kind === 'boolean') {
    return (
      <View style={styles.row}>
        <View style={styles.text}>
          <Text variant="bodySm">{label}</Text>
          {field.description && (
            <Text variant="caption" tone="muted">
              {field.description}
            </Text>
          )}
        </View>
        <Switch
          value={props.value === 'true'}
          onChange={handleSwitch}
          label={label}
          disabled={!props.enabled}
        />
      </View>
    )
  }

  return (
    <View style={styles.field}>
      <Text variant="bodySm" tone="body">
        {label}
        {field.required && <Text tone="warn">{CHAT.question.required}</Text>}
      </Text>
      {field.kind === 'choice' ? (
        field.choices.map((choice) => (
          <Option
            key={choice.value}
            value={choice.value}
            label={choice.label}
            selected={choice.value === props.value}
            disabled={!props.enabled}
            onSelect={handleText}
          />
        ))
      ) : (
        <Input
          value={props.value}
          editable={props.enabled}
          keyboardType={field.kind === 'text' ? 'default' : 'numeric'}
          autoCapitalize="none"
          onChangeText={handleText}
        />
      )}
      {field.description && (
        <Text variant="caption" tone="muted">
          {field.description}
        </Text>
      )}
    </View>
  )
}

const makeStyles = defineStyles((theme) => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm2 },
  text: { flex: 1, gap: theme.spacing.xxs },
  field: { gap: theme.spacing.xs },
}))
