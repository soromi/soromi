import { useCallback, useState } from 'react'
import { ScrollView, View } from 'react-native'

//Components
import { IconButton, Input } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Components
import { TypeKey } from './type-key'

//Constants
import { BROWSER } from '../constants/browser'

//Services
import { LinkService } from '@/services/link'

//Type
import type { TypeBarProps } from '../types'

/**
 * Typing into the page: a picture of a page cannot bring the keyboard up by itself, so what is
 * typed here goes to whatever on the page has the focus (tap it first), and the keys a phone's
 * keyboard does not send are beside it. The keyboard's own return sends the text and presses Enter,
 * which is what ending a line on a page means.
 */
export const TypeBar = (props: TypeBarProps) => {
  const styles = useThemedStyles(makeStyles)
  const tab = props.tab
  const [draft, setDraft] = useState('')

  const sendText = useCallback(() => {
    if (draft === '') return
    LinkService.send({ type: 'browser-input', tab, input: { kind: 'text', text: draft } })
    setDraft('')
  }, [draft, tab])

  const handleKey = useCallback(
    (key: string) => LinkService.send({ type: 'browser-input', tab, input: { kind: 'key', key } }),
    [tab],
  )

  const handleSubmit = useCallback(() => {
    sendText()
    handleKey('Enter')
  }, [sendText, handleKey])

  return (
    <View style={styles.root}>
      <View style={styles.line}>
        <Input
          autoFocus
          style={styles.input}
          value={draft}
          placeholder={BROWSER.type.placeholder}
          accessibilityLabel={BROWSER.type.placeholder}
          autoCapitalize="none"
          autoCorrect={false}
          blurOnSubmit={false}
          returnKeyType="send"
          onChangeText={setDraft}
          onSubmitEditing={handleSubmit}
        />
        <IconButton
          icon="arrow-up"
          variant="primary"
          label={BROWSER.type.send}
          disabled={draft === ''}
          onPress={sendText}
        />
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="always"
        style={styles.strip}
        contentContainerStyle={styles.keys}
      >
        {BROWSER.type.keys.map((item) => (
          <TypeKey key={item.key} item={item} onPress={handleKey} />
        ))}
      </ScrollView>
    </View>
  )
}

const makeStyles = defineStyles((theme) => ({
  root: {
    gap: theme.spacing.sm,
    paddingHorizontal: theme.spacing.sm2,
    paddingVertical: theme.spacing.sm,
    borderTopWidth: theme.borderWidth.hairline,
    borderTopColor: theme.border.default,
  },
  line: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm },
  input: { flex: 1 },
  strip: { flexGrow: 0 },
  keys: { gap: theme.spacing.sm },
}))
