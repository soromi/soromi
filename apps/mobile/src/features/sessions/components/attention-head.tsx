import { View } from 'react-native'

//Components
import { Button, Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Constants
import { SESSIONS } from '../constants/sessions'

//Type
import type { AttentionHeadProps } from '../types'

/** Over what needs the person: how many there are, and the way to count the finished as seen. */
export const AttentionHead = (props: AttentionHeadProps) => {
  const styles = useThemedStyles(makeStyles)

  return (
    <View style={styles.root}>
      <Text variant="label" tone="action" style={styles.title}>
        {`${SESSIONS.home.attention}${SESSIONS.separator}${props.count}`}
      </Text>
      {props.clearable && (
        <Button
          size="sm"
          variant="plain"
          label={SESSIONS.attention.clear}
          onPress={props.onClear}
        />
      )}
    </View>
  )
}

const makeStyles = defineStyles((theme) => ({
  root: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: theme.control.sm,
    paddingLeft: theme.spacing.md,
    paddingRight: theme.spacing.md,
  },
  title: { flex: 1 },
}))
