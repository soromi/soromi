import { CALM_FIELD, workspaceColor } from '@soromi/core'
import { useIsFocused } from 'expo-router'
import { View } from 'react-native'

//Components
import { DotField, Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Constants
import { SESSIONS } from '../constants/sessions'

//Type
import type { NoSessionsProps } from '../types'

/** A workspace with no session yet: a soft blob of dots in its colour, and what to do. */
export const NoSessions = (props: NoSessionsProps) => {
  const styles = useThemedStyles(makeStyles)
  const focused = useIsFocused()
  const workspace = props.workspace

  return (
    <View style={styles.root}>
      <View style={styles.field}>
        <DotField
          color={workspaceColor(workspace.name, workspace.color)}
          preset={CALM_FIELD}
          active={focused}
        />
      </View>
      <Text variant="title">{SESSIONS.workspace.empty}</Text>
      <Text variant="bodySm" tone="muted" style={styles.hint}>
        {SESSIONS.workspace.emptyHint}
      </Text>
    </View>
  )
}

const makeStyles = defineStyles((theme) => ({
  root: { alignItems: 'center', gap: theme.spacing.xs, padding: theme.spacing.xl },
  field: { ...SESSIONS.workspace.field, maxWidth: '100%' },
  hint: { textAlign: 'center' },
}))
