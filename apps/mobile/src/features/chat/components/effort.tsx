import { effortLabel } from '@soromi/core'
import { useMemo } from 'react'
import { View } from 'react-native'

//Components
import { Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Components
import { EffortStop } from './effort-stop'

//Constants
import { CHAT } from '../constants/chat'

//Helpers
import { getEffortFill } from '../helpers'

//Type
import type { EffortProps } from '../types'

/** The effort ladder as a track filled up to the level in use, with a stop to tap for each. */
export const EffortSlider = (props: EffortProps) => {
  const styles = useThemedStyles(makeStyles)
  const levels = props.models.effortLevels
  const at = Math.max(0, levels.indexOf(props.level))

  const fill = useMemo(
    () => [styles.fill, { width: getEffortFill(at, levels.length) }],
    [styles, at, levels.length],
  )

  return (
    <View style={styles.root}>
      <View style={styles.line}>
        <Text variant="label" tone="muted" style={styles.title}>
          {CHAT.run.effort}
        </Text>
        <Text variant="bodySmSemiBold">{effortLabel(props.models, props.level)}</Text>
      </View>
      <View style={styles.ladder}>
        <View style={styles.track}>
          <View style={fill} />
        </View>
        {levels.map((level, index) => (
          <EffortStop
            key={level}
            level={level}
            label={effortLabel(props.models, level)}
            current={index === at}
            reached={index <= at}
            onPick={props.onPick}
          />
        ))}
      </View>
    </View>
  )
}

const makeStyles = defineStyles((theme) => ({
  root: {
    gap: theme.spacing.xs,
    marginTop: theme.spacing.xs,
    padding: theme.spacing.md,
    borderTopWidth: theme.borderWidth.hairline,
    borderTopColor: theme.border.default,
  },
  line: { flexDirection: 'row', alignItems: 'center' },
  title: { flex: 1 },
  ladder: { flexDirection: 'row', justifyContent: 'space-between' },
  // Through the middle of the first stop to the middle of the last.
  track: {
    position: 'absolute',
    top: CHAT.run.stop / 2 - 1.5,
    left: CHAT.run.stop / 2,
    right: CHAT.run.stop / 2,
    height: 3,
    borderRadius: theme.borderRadius.round,
    backgroundColor: theme.border.default,
  },
  fill: {
    height: '100%',
    borderRadius: theme.borderRadius.round,
    backgroundColor: theme.surface.action,
  },
}))
