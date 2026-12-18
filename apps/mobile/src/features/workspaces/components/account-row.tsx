import { isSigningIn } from '@soromi/core'
import { useCallback, useState } from 'react'
import { View } from 'react-native'

//Components
import { Button, IconButton, Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Components
import { SignInSheet } from './sign-in'

//Constants
import { WORKSPACES } from '../constants/workspaces'

//Hooks
import { useLogin } from '../hooks/use-login'

//Services
import { LinkService } from '@/services/link'

//Type
import type { AccountRowProps } from '../types'

/**
 * An account an agent is bound to, as a row of its card. The first is the one its sessions start
 * under, and says so; one can be taken off while the agent has others. One whose login is not
 * signed in says so, and signs in from here (a sign-in already going is shown, not started over).
 */
export const AccountRow = (props: AccountRowProps) => {
  const styles = useThemedStyles(makeStyles)
  const onRemove = props.onRemove
  const agent = props.agent
  const account = props.account

  const login = useLogin(agent, account)
  const [signingIn, setSigningIn] = useState(false)
  const configDir = login.configDir
  const step = login.step
  const going = isSigningIn(step)
  const signedOut = configDir !== null && login.signedIn === false

  const handleRemove = useCallback(() => onRemove(agent, account), [onRemove, agent, account])

  const handleSignIn = useCallback(() => {
    if (configDir === null) return
    if (!going) LinkService.send({ type: 'start-sign-in', provider: agent, configDir })
    setSigningIn(true)
  }, [configDir, going, agent])

  const handleSignInClose = useCallback(() => setSigningIn(false), [])

  return (
    <View style={styles.row}>
      <View style={styles.name}>
        <Text variant="body" numberOfLines={1}>
          {account}
        </Text>
        {signedOut && (
          <Text variant="caption" tone="warn">
            {going ? WORKSPACES.signIn.signingIn : WORKSPACES.signIn.signedOut}
          </Text>
        )}
      </View>
      {signedOut && (
        <Button
          size="sm"
          variant="secondary"
          label={going ? WORKSPACES.signIn.resume : WORKSPACES.signIn.action}
          onPress={handleSignIn}
        />
      )}
      {props.first && (
        <View style={styles.badge}>
          <Text variant="captionSemiBold" tone="muted">
            {WORKSPACES.settings.defaultAccount}
          </Text>
        </View>
      )}
      {props.removable && (
        <IconButton
          icon="close"
          size="sm"
          label={WORKSPACES.settings.removeAccount}
          onPress={handleRemove}
        />
      )}
      {configDir !== null && (
        <SignInSheet
          visible={signingIn}
          agent={agent}
          account={account}
          configDir={configDir}
          step={step}
          onClose={handleSignInClose}
        />
      )}
    </View>
  )
}

const makeStyles = defineStyles((theme) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    minHeight: theme.control.md,
    paddingVertical: theme.spacing.xs,
    paddingLeft: theme.spacing.md,
    paddingRight: theme.spacing.xs,
  },
  name: { flex: 1 },
  badge: {
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: theme.spacing.xxs,
    borderRadius: theme.borderRadius.round,
    backgroundColor: theme.surface.active,
  },
}))
