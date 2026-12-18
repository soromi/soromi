import { agentLabel } from '@soromi/core'
import { useCallback, useState } from 'react'
import { Pressable, View } from 'react-native'

//Components
import { Icon, Option, ProviderMark, Sheet, Switch, Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Components
import { NewAccountSheet } from './new-account'

//Constants
import { WORKSPACES } from '../constants/workspaces'

//Type
import type { NewAgentProps } from '../types'

/**
 * One agent of a new workspace: whether it works there, and the account it would run under, with
 * the others to pick and a new one to make. An agent nobody is signed in to has no account yet.
 */
export const NewAgentRow = (props: NewAgentProps) => {
  const styles = useThemedStyles(makeStyles)
  const [picking, setPicking] = useState(false)
  const [creating, setCreating] = useState(false)
  const row = props.row
  const agent = row.agent
  const onChange = props.onChange
  const label = agentLabel(agent)

  const handleSwitch = useCallback((on: boolean) => onChange(agent, { on }), [onChange, agent])
  const handleOpen = useCallback(
    () => (row.accounts.length > 0 ? setPicking(true) : setCreating(true)),
    [row.accounts.length],
  )
  const handleClose = useCallback(() => setPicking(false), [])
  const handleSelect = useCallback(
    (account: string) => {
      setPicking(false)
      if (account === WORKSPACES.newAccount.value) {
        // The list goes first: iOS shows no other sheet over one still leaving.
        setTimeout(() => setCreating(true), WORKSPACES.newAccount.sheetDelayMs)
        return
      }
      onChange(agent, { on: true, account })
    },
    [onChange, agent],
  )
  const handleCreated = useCallback(
    (account: string) => {
      setCreating(false)
      onChange(agent, { on: true, account })
    },
    [onChange, agent],
  )
  const handleCreateClose = useCallback(() => setCreating(false), [])

  return (
    <View style={styles.row}>
      <ProviderMark provider={agent} size={20} />
      <Pressable
        accessibilityRole="button"
        accessibilityHint={WORKSPACES.create.accountHint}
        style={styles.text}
        onPress={handleOpen}
      >
        <Text variant="body">{label}</Text>
        <View style={styles.account}>
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {row.account ?? WORKSPACES.create.noAccount}
          </Text>
          <Icon name="chevron-down" size={12} />
        </View>
      </Pressable>
      <Switch label={label} value={row.on} onChange={handleSwitch} />
      <Sheet visible={picking} title={WORKSPACES.create.account(label)} onClose={handleClose}>
        {row.accounts.map((account) => (
          <Option
            key={account}
            value={account}
            label={account}
            selected={account === row.account}
            onSelect={handleSelect}
          />
        ))}
        <Option
          value={WORKSPACES.newAccount.value}
          label={WORKSPACES.newAccount.action}
          onSelect={handleSelect}
        />
      </Sheet>
      <NewAccountSheet
        visible={creating}
        agent={agent}
        onCreated={handleCreated}
        onClose={handleCreateClose}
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
    paddingVertical: theme.spacing.sm2,
  },
  text: { flex: 1 },
  account: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs },
}))
