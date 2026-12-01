import { useCallback, useMemo, useState } from 'react'
import { View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

//Components
import { Button, IconButton, Input, Loader, PageStream, Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Components
import { TypeBar } from './type-bar'

//Constants
import { BROWSER } from '../constants/browser'

//Hooks
import { useBrowserStream } from '../hooks/use-browser-stream'

//Services
import { LinkService } from '@/services/link'

//State
import {
  useDaemonBrowserFailure,
  useDaemonBrowserPage,
  useDaemonInControl,
} from '@/states/daemon/daemon.state.hook'
import { useLinkOnline } from '@/states/link/link.state.hook'

//Type
import type { BrowserAction } from '@soromi/protocol'
import type { BrowserPaneProps } from '../types'

/**
 * A Browser tab's page, live: it runs on the computer and shows here as a picture, so `localhost`
 * is that machine's. The device in control drives it, with taps, scrolling and the bar to type in;
 * any other watches, and is offered taking over above (`ControlBar`).
 */
export const BrowserPane = (props: BrowserPaneProps) => {
  const styles = useThemedStyles(makeStyles)
  const insets = useSafeAreaInsets()
  const tab = props.tab.id
  const stream = useBrowserStream(tab)
  const page = useDaemonBrowserPage(tab)
  const failure = useDaemonBrowserFailure(tab)
  const inControl = useDaemonInControl()
  const online = useLinkOnline()
  const driving = inControl && online
  const [draft, setDraft] = useState<string | null>(null)
  const [typing, setTyping] = useState(false)

  const address = draft ?? page?.url ?? props.tab.url
  const loading = page?.loading ?? false

  const inset = useMemo(() => ({ paddingBottom: insets.bottom }), [insets.bottom])

  const go = useCallback(
    (action: BrowserAction) => LinkService.send({ type: 'browser-go', tab, action }),
    [tab],
  )
  const handleBack = useCallback(() => go('back'), [go])
  const handleForward = useCallback(() => go('forward'), [go])
  const handleReload = useCallback(() => go(loading ? 'stop' : 'reload'), [go, loading])
  const handleToggleTyping = useCallback(() => setTyping((now) => !now), [])

  // Shown as the page has it until it is being edited, and again once it is left alone.
  const handleFocus = useCallback(() => setDraft(address), [address])
  const handleBlur = useCallback(() => setDraft(null), [])
  const handleSubmit = useCallback(() => {
    if (draft?.trim()) LinkService.send({ type: 'browser-navigate', tab, url: draft.trim() })
    setDraft(null)
  }, [draft, tab])

  return (
    <View style={[styles.root, inset]}>
      <View style={styles.bar}>
        <IconButton
          icon="chevron-left"
          size="sm"
          label={BROWSER.open.back}
          disabled={!driving || !page?.canGoBack}
          onPress={handleBack}
        />
        <IconButton
          icon="chevron-right"
          size="sm"
          label={BROWSER.open.forward}
          disabled={!driving || !page?.canGoForward}
          onPress={handleForward}
        />
        <IconButton
          icon={loading ? 'close' : 'refresh'}
          size="sm"
          label={loading ? BROWSER.open.stop : BROWSER.open.reload}
          disabled={!driving}
          onPress={handleReload}
        />
        <Input
          style={styles.address}
          value={address}
          accessibilityLabel={BROWSER.address.label}
          placeholder={BROWSER.address.placeholder}
          editable={driving}
          selectTextOnFocus
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          returnKeyType="go"
          numberOfLines={1}
          onChangeText={setDraft}
          onFocus={handleFocus}
          onBlur={handleBlur}
          onSubmitEditing={handleSubmit}
        />
        <IconButton
          icon="keyboard"
          size="sm"
          label={BROWSER.type.toggle}
          disabled={!driving}
          onPress={handleToggleTyping}
        />
      </View>

      <View style={styles.stream}>
        <PageStream
          streamRef={stream.stream}
          driving={driving}
          onSize={stream.handleSize}
          onDrawn={stream.handleDrawn}
          onTouch={stream.handleTouch}
        />
        {failure ? (
          <View style={styles.over}>
            <Text variant="bodySm" tone="body" style={styles.message}>
              {failure}
            </Text>
            <Button
              size="sm"
              variant="secondary"
              label={BROWSER.retry}
              onPress={stream.handleRetry}
            />
          </View>
        ) : (
          !stream.showing && (
            <View style={styles.over} pointerEvents="none">
              <Loader />
            </View>
          )
        )}
      </View>

      {typing && driving && <TypeBar tab={tab} />}
    </View>
  )
}

const makeStyles = defineStyles((theme) => ({
  root: { flex: 1 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xxs,
    paddingHorizontal: theme.spacing.sm,
    paddingBottom: theme.spacing.sm,
  },
  address: { flex: 1, minHeight: theme.control.sm, height: theme.control.sm },
  stream: {
    flex: 1,
    borderTopWidth: theme.borderWidth.hairline,
    borderTopColor: theme.border.default,
  },
  over: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.sm2,
    padding: theme.spacing.xl,
    backgroundColor: theme.surface.page,
  },
  message: { textAlign: 'center' },
}))
