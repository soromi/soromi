import { CALM_FIELD } from '@soromi/core'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { View } from 'react-native'

//Components
import { Card, DotField, Text } from '@/components'

//Config
import { defineStyles, useTheme, useThemedStyles } from '@/config/theme'

//Components
import { AttentionHead } from './attention-head'
import { AttentionRow } from './attention-row'

//Constants
import { SESSIONS } from '../constants/sessions'

//Helpers
import { animateFold } from '@/hooks/fold'
import { getAttentionKey, getFinished } from '../helpers'

//State
import { useSeenActions } from '@/states/seen/seen.state.hook'

//Type
import type { AttentionProps } from '../types'

/**
 * The top of the home, while any session needs the person: the ones stuck, waiting for an answer,
 * or finished and not looked at, whichever workspace they are in, on one card. The finished ones
 * can be cleared from its head; with nothing left, a word says so for a moment, and the card goes.
 */
export const AttentionList = (props: AttentionProps) => {
  const styles = useThemedStyles(makeStyles)
  const theme = useTheme()
  const seen = useSeenActions()
  const [cleared, setCleared] = useState(false)
  const items = props.items

  const finished = useMemo(() => getFinished(items), [items])

  const handleClear = useCallback(() => {
    animateFold()
    seen.mark(finished)
    if (finished.length === items.length) setCleared(true)
  }, [seen, finished, items.length])

  useEffect(() => {
    if (!cleared) return
    const timer = setTimeout(() => {
      animateFold()
      setCleared(false)
    }, SESSIONS.attention.doneMs)

    return () => clearTimeout(timer)
  }, [cleared])

  if (items.length === 0) {
    if (!cleared) return null

    return (
      <View style={styles.root}>
        <View accessibilityLiveRegion="polite" style={styles.done}>
          <DotField color={theme.surface.action} preset={CALM_FIELD} />
          <View style={styles.word}>
            <Text variant="bodySm">{SESSIONS.attention.done}</Text>
          </View>
        </View>
      </View>
    )
  }

  return (
    <View style={styles.root}>
      <View style={styles.card}>
        <AttentionHead count={items.length} clearable={finished.length > 0} onClear={handleClear} />
        <Card>
          {items.map((item) => (
            <AttentionRow
              key={getAttentionKey(item)}
              item={item}
              now={props.now}
              onMenu={props.onMenu}
            />
          ))}
        </Card>
      </View>
    </View>
  )
}

const makeStyles = defineStyles((theme) => ({
  root: { paddingHorizontal: theme.spacing.md, paddingTop: theme.spacing.sm2 },
  card: {
    overflow: 'hidden',
    borderWidth: theme.borderWidth.hairline,
    borderColor: theme.border.action,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.surface.hint,
  },
  done: {
    alignItems: 'center',
    justifyContent: 'center',
    height: SESSIONS.attention.height,
    overflow: 'hidden',
    borderWidth: theme.borderWidth.hairline,
    borderColor: theme.border.action,
    borderRadius: theme.borderRadius.lg,
  },
  word: {
    paddingHorizontal: theme.spacing.sm2,
    paddingVertical: theme.spacing.xs,
    borderRadius: theme.borderRadius.round,
    backgroundColor: theme.surface.page,
  },
}))
