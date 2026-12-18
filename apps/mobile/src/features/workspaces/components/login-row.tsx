import { agentLabel, isSigningIn, loginFolder, loginKey } from '@soromi/core'
import { useCallback, useState } from 'react'
import { View } from 'react-native'

//Components
import { Button, ProviderMark, Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Components
import { SignInSheet } from './sign-in'

//Constants
import { WORKSPACES } from '../constants/workspaces'

//Services
import { LinkService } from '@/services/link'

//State
import { useDaemonSignIn } from '@/states/daemon/daemon.state.hook'

//Type
import type { LoginRowProps } from '../types'

/**
 * One of an account's logins: its agent, where it is kept, and whether it is signed in. One that
 * is not signs in from here (a sign-in already going is shown, not started over).
 */
export const LoginRow = (props: LoginRowProps) => {
  const styles = useThemedStyles(makeStyles)
  const { agent, configDir, signedIn } = props.login
  const step = useDaemonSignIn(loginKey(agent, configDir))
  const going = isSigningIn(step)
  const [open, setOpen] = useState(false)

  const handleSignIn = useCallback(() => {
    if (!going) LinkService.send({ type: 'start-sign-in', provider: agent, configDir })
    setOpen(true)
  }, [going, agent, configDir])
  const handleClose = useCallback(() => setOpen(false), [])

  return (
    <View style={styles.row}>
      <ProviderMark provider={agent} size={18} />
      <View style={styles.text}>
        <Text variant="body">{agentLabel(agent)}</Text>
        <Text variant="mono" tone="muted" numberOfLines={1}>
          {loginFolder(props.login)}
        </Text>
      </View>
      {signedIn === false ? (
        <Button
          size="sm"
          variant="secondary"
          label={going ? WORKSPACES.signIn.resume : WORKSPACES.signIn.action}
          onPress={handleSignIn}
        />
      ) : (
        <Text variant="bodySm" tone={signedIn ? 'action' : 'muted'}>
          {signedIn ? WORKSPACES.signIn.signedIn : WORKSPACES.signIn.unknown}
        </Text>
      )}
      <SignInSheet
        visible={open}
        agent={agent}
        account={props.account}
        configDir={configDir}
        step={step}
        onClose={handleClose}
      />
    </View>
  )
}

const makeStyles = defineStyles((theme) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm2,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
  },
  text: { flex: 1 },
}))
