import { loginUsageNote, usageAgentName } from '@soromi/core'
import { View } from 'react-native'

//Components
import { ProviderMark, Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Components
import { UsageBar } from './window'

//Helpers
import { getPlanLabel } from '../helpers'

//Type
import type { LoginProps } from '../types'

/**
 * One of an account's logins: its agent and plan, and each of its windows as a bar. One that shows
 * none says why, in place of the bars.
 */
export const LoginUsageRow = (props: LoginProps) => {
  const styles = useThemedStyles(makeStyles)
  const login = props.login
  const usage = login.usage
  const note = loginUsageNote(login)

  return (
    <View style={styles.root}>
      <View style={styles.heading}>
        <ProviderMark provider={login.agent} size={16} />
        <Text variant="body" style={styles.name}>
          {usageAgentName(login.agent)}
        </Text>
        {usage?.plan && (
          <Text variant="captionSemiBold" tone="muted">
            {getPlanLabel(usage.plan)}
          </Text>
        )}
      </View>
      {note && (
        <Text variant="bodySm" tone="muted">
          {note}
        </Text>
      )}
      {usage?.windows.map((window) => (
        <UsageBar key={window.label} window={window} now={props.now} />
      ))}
    </View>
  )
}

const makeStyles = defineStyles((theme) => ({
  root: { gap: theme.spacing.sm2 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm2 },
  name: { flex: 1 },
}))
