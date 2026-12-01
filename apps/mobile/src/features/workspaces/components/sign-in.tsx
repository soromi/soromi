import { agentLabel, isSigningIn } from '@soromi/core'
import { useCallback, useState } from 'react'
import { Linking, View } from 'react-native'

//Components
import { Button, Input, Loader, Sheet, Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Constants
import { WORKSPACES } from '../constants/workspaces'

//Services
import { ClipboardService } from '@/services/clipboard'
import { LinkService } from '@/services/link'

//Type
import type { SignInProps } from '../types'

/**
 * Signs an account's agent in from the phone, that agent's own way: the computer runs its sign-in
 * and this says what it asks for, a page to sign in on (opened in the phone's browser) and a code
 * to enter there or to bring back. It carries on while the browser is in front, and the sheet can
 * be put away meanwhile; Cancel stops it.
 */
export const SignInSheet = (props: SignInProps) => {
  const styles = useThemedStyles(makeStyles)
  const [draft, setDraft] = useState('')
  const [copied, setCopied] = useState(false)
  const agent = agentLabel(props.agent)
  const provider = props.agent
  const configDir = props.configDir
  const step = props.step
  const onClose = props.onClose
  const url = step?.state === 'open' ? step.url : null
  const code = step?.state === 'open' ? step.code : undefined
  const going = isSigningIn(step)

  const handleOpen = useCallback(() => {
    if (url) void Linking.openURL(url)
  }, [url])

  const handleCopy = useCallback(() => {
    if (!code) return
    void ClipboardService.copy(code)
    setCopied(true)
  }, [code])

  const handleSend = useCallback(() => {
    if (!draft.trim()) return
    LinkService.send({ type: 'sign-in-code', provider, configDir, code: draft.trim() })
    setDraft('')
  }, [draft, provider, configDir])

  const handleRetry = useCallback(
    () => LinkService.send({ type: 'start-sign-in', provider, configDir }),
    [provider, configDir],
  )

  const handleCancel = useCallback(() => {
    LinkService.send({ type: 'cancel-sign-in', provider, configDir })
    onClose()
  }, [provider, configDir, onClose])

  return (
    <Sheet visible={props.visible} title={WORKSPACES.signIn.title(agent)} onClose={onClose}>
      <View style={styles.body}>
        <Text variant="caption" tone="muted">
          {WORKSPACES.signIn.account(props.account)}
        </Text>

        {(!step || step.state === 'starting' || step.state === 'cancelled') && (
          <View style={styles.waiting}>
            <Loader />
            <Text variant="bodySm" tone="body">
              {WORKSPACES.signIn.starting(agent)}
            </Text>
          </View>
        )}

        {step?.state === 'checking' && (
          <View style={styles.waiting}>
            <Loader />
            <Text variant="bodySm" tone="body">
              {WORKSPACES.signIn.checking}
            </Text>
          </View>
        )}

        {step?.state === 'open' && code && (
          <>
            <Text variant="bodySm" tone="body">
              {WORKSPACES.signIn.enter(agent)}
            </Text>
            <View style={styles.code}>
              <Text variant="mono" style={styles.codeText}>
                {code}
              </Text>
              <Button
                size="sm"
                variant="secondary"
                label={copied ? WORKSPACES.signIn.copied : WORKSPACES.signIn.copy}
                onPress={handleCopy}
              />
            </View>
            <Button label={WORKSPACES.signIn.openPage} onPress={handleOpen} />
            <Text variant="caption" tone="muted">
              {WORKSPACES.signIn.byItself}
            </Text>
          </>
        )}

        {step?.state === 'open' && !code && (
          <>
            <Text variant="bodySm" tone="body">
              {!step.opened
                ? WORKSPACES.signIn.paste(agent)
                : step.paste
                  ? WORKSPACES.signIn.opened(agent)
                  : WORKSPACES.signIn.startedThere(agent)}
            </Text>
            {step.opened && !step.paste ? (
              // Its page hands back to the computer, so it can only be finished there: from here,
              // the sign-in starts over the phone's way.
              <Button
                variant="secondary"
                label={WORKSPACES.signIn.restartHere}
                onPress={handleRetry}
              />
            ) : (
              <Button label={WORKSPACES.signIn.openPage} onPress={handleOpen} />
            )}
            {step.paste ? (
              <View style={styles.paste}>
                <Input
                  mono
                  style={styles.input}
                  value={draft}
                  onChangeText={setDraft}
                  placeholder={WORKSPACES.signIn.placeholder}
                  autoCapitalize="none"
                  autoCorrect={false}
                  onSubmitEditing={handleSend}
                />
                <Button
                  variant="secondary"
                  label={WORKSPACES.signIn.send}
                  disabled={!draft.trim()}
                  onPress={handleSend}
                />
              </View>
            ) : (
              <Text variant="caption" tone="muted">
                {WORKSPACES.signIn.byItself}
              </Text>
            )}
          </>
        )}

        {step?.state === 'done' && (
          <Text variant="bodySm" tone="action">
            {WORKSPACES.signIn.done}
          </Text>
        )}

        {step?.state === 'failed' && (
          <>
            <Text variant="bodySm" tone="danger">
              {step.message}
            </Text>
            <Button variant="secondary" label={WORKSPACES.signIn.retry} onPress={handleRetry} />
          </>
        )}

        <View style={styles.footer}>
          {going ? (
            <Button variant="plain" label={WORKSPACES.signIn.cancel} onPress={handleCancel} />
          ) : (
            <Button variant="plain" label={WORKSPACES.signIn.close} onPress={onClose} />
          )}
        </View>
      </View>
    </Sheet>
  )
}

const makeStyles = defineStyles((theme) => ({
  body: {
    gap: theme.spacing.sm2,
    paddingHorizontal: theme.spacing.md,
    paddingBottom: theme.spacing.sm,
  },
  waiting: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm2,
    paddingVertical: theme.spacing.sm,
  },
  code: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm },
  codeText: {
    flex: 1,
    textAlign: 'center',
    letterSpacing: 2,
    paddingVertical: theme.spacing.sm2,
    borderWidth: theme.borderWidth.hairline,
    borderColor: theme.border.default,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.surface.raised,
    overflow: 'hidden',
  },
  paste: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm },
  input: { flex: 1 },
  footer: { alignItems: 'flex-end' },
}))
