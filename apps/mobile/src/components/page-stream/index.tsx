import { useCallback, useEffect, useMemo, useRef } from 'react'
import { WebView } from 'react-native-webview'

//Config
import { useTheme, useThemedStyles } from '@/config/theme'

//Helpers
import { drawCall, parseStreamMessage } from './helpers'

//Styles
import { makeStyles } from './styles'

//Type
import type { WebViewMessageEvent } from 'react-native-webview'
import type { PageStreamHandle, Props } from './types'

//Assets
import { STREAM_PAGE } from './page'

const ORIGINS = ['*']

/**
 * A page running somewhere else, as a live picture: frames are drawn in a web view, which swaps
 * them without a flicker and says exactly where a finger is, and touches come back as what they
 * mean on that page. Nothing of the page itself runs here.
 */
export const PageStream = (props: Props) => {
  const theme = useTheme()
  const styles = useThemedStyles(makeStyles)
  const view = useRef<WebView>(null)
  const streamRef = props.streamRef
  const driving = props.driving
  const onSize = props.onSize
  const onDrawn = props.onDrawn
  const onTouch = props.onTouch

  const source = useMemo(
    () => ({ html: STREAM_PAGE.replaceAll('__BACKGROUND__', theme.surface.page) }),
    [theme],
  )

  const handle = useMemo<PageStreamHandle>(
    () => ({
      draw: (seq, data, width, height) =>
        view.current?.injectJavaScript(drawCall(seq, data, width, height)),
    }),
    [],
  )

  useEffect(() => {
    streamRef.current = handle

    return () => {
      streamRef.current = null
    }
  }, [streamRef, handle])

  const handleMessage = useCallback(
    (event: WebViewMessageEvent) => {
      const message = parseStreamMessage(event.nativeEvent.data)
      if (!message) return
      if (message.type === 'size') {
        onSize({ width: message.width, height: message.height, scale: message.scale })
      } else if (message.type === 'drawn') {
        onDrawn(message.seq)
      } else if (!driving) {
        return
      } else if (message.type === 'tap') {
        onTouch({ kind: 'tap', x: message.x, y: message.y })
      } else {
        onTouch({ kind: 'wheel', x: message.x, y: message.y, dx: message.dx, dy: message.dy })
      }
    },
    [driving, onSize, onDrawn, onTouch],
  )

  return (
    <WebView
      ref={view}
      originWhitelist={ORIGINS}
      source={source}
      style={styles.view}
      // The page takes every touch itself; the web view has nowhere to go.
      scrollEnabled={false}
      overScrollMode="never"
      bounces={false}
      setBuiltInZoomControls={false}
      onMessage={handleMessage}
    />
  )
}
