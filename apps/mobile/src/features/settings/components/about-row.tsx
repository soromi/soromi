import { View } from 'react-native'

//Components
import { Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Type
import type { AboutRowProps } from '../types'

/** A row of About's card: what it is, a line on it, and what goes with it at the right. */
export const AboutRow = (props: AboutRowProps) => {
  const styles = useThemedStyles(makeStyles)

  return (
    <View style={styles.row}>
      <View style={styles.text}>
        <Text variant="body">{props.title}</Text>
        {props.detail && (
          <Text variant="caption" tone="muted">
            {props.detail}
          </Text>
        )}
      </View>
      {props.trailing}
    </View>
  )
}

const makeStyles = defineStyles((theme) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm2,
    minHeight: theme.control.md,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm2,
  },
  text: { flex: 1, gap: theme.spacing.xxs },
}))
