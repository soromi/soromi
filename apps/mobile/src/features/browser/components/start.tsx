import { useCallback, useState } from 'react'
import { ScrollView, View } from 'react-native'

//Components
import { Card, Input, Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Components
import { PortRow } from './port-row'

//Constants
import { BROWSER } from '../constants/browser'

//Hooks
import { useLocalPorts } from '../hooks/use-local-ports'

//Type
import type { BrowserStartProps } from '../types'

/**
 * What a tab with nothing open offers: an address to type, and whatever is listening on the
 * computer, so a dev server a session just started is one tap away. The address is the computer's
 * own: `localhost` here is that machine, not this phone.
 */
export const BrowserStart = (props: BrowserStartProps) => {
  const styles = useThemedStyles(makeStyles)
  const ports = useLocalPorts()
  const [draft, setDraft] = useState('')
  const onOpen = props.onOpen

  const handleSubmit = useCallback(() => {
    if (draft.trim()) onOpen(draft.trim())
  }, [draft, onOpen])

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text variant="bodySm" tone="muted">
        {BROWSER.empty}
      </Text>
      <Input
        value={draft}
        placeholder={BROWSER.address.placeholder}
        accessibilityLabel={BROWSER.address.label}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        returnKeyType="go"
        onChangeText={setDraft}
        onSubmitEditing={handleSubmit}
      />
      {props.failure && (
        <Text variant="bodySm" tone="danger">
          {props.failure}
        </Text>
      )}
      <View style={styles.ports}>
        <Text variant="label" tone="muted">
          {BROWSER.ports.title}
        </Text>
        {ports.length === 0 ? (
          <Text variant="bodySm" tone="muted">
            {BROWSER.ports.none}
          </Text>
        ) : (
          <Card>
            {ports.map((port) => (
              <PortRow key={port.port} port={port.port} process={port.process} onOpen={onOpen} />
            ))}
          </Card>
        )}
      </View>
    </ScrollView>
  )
}

const makeStyles = defineStyles((theme) => ({
  content: { gap: theme.spacing.md, padding: theme.spacing.md },
  ports: { gap: theme.spacing.sm },
}))
