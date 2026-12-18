import { agentLabel, joinNames } from '@soromi/core'
import { useCallback } from 'react'
import { Pressable, View } from 'react-native'

//Components
import { Icon, ProviderMark, Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Constants
import { WORKSPACES } from '../constants/workspaces'

//Type
import type { PressableStateCallbackType } from 'react-native'
import type { AccountEntryProps } from '../types'

/** One account in the list of them: the agents it signs in, and what of it wants the person. */
export const AccountEntry = (props: AccountEntryProps) => {
  const styles = useThemedStyles(makeStyles)
  const account = props.account
  const name = account.name
  const onOpen = props.onOpen
  const out = account.logins.filter((login) => login.signedIn === false)
  const warn = out.length > 0 || (props.integrations?.warn ?? false)
  const line =
    out.length > 0
      ? WORKSPACES.accounts.signedOut(joinNames(out.map((login) => agentLabel(login.agent))))
      : (props.integrations?.text ??
        (account.logins.length === 0 ? WORKSPACES.accounts.noLogins : ''))

  const handlePress = useCallback(() => onOpen(name), [onOpen, name])

  const getStyle = useCallback(
    (state: PressableStateCallbackType) => [styles.row, state.pressed && styles.pressed],
    [styles],
  )

  return (
    <Pressable accessibilityRole="button" style={getStyle} onPress={handlePress}>
      <View style={styles.text}>
        <Text variant="body" numberOfLines={1}>
          {name}
        </Text>
        {line !== '' && (
          <Text variant="bodySm" tone={warn ? 'warn' : 'muted'} numberOfLines={1}>
            {line}
          </Text>
        )}
      </View>
      {account.logins.map((login) => (
        <ProviderMark key={login.agent} provider={login.agent} size={16} />
      ))}
      <Icon name="chevron-right" size={16} />
    </Pressable>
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
  pressed: { backgroundColor: theme.surface.active },
  text: { flex: 1 },
}))
