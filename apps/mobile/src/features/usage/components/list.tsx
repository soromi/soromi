import { useCallback, useMemo, useState } from 'react'
import { View } from 'react-native'

//Components
import { Button, Segmented, Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Components
import { AccountUsageCard } from './account'

//Constants
import { USAGE } from '../constants/usage'

//Helpers
import { getAccountKey, toAccounts } from '../helpers'

//Hooks
import { useLoginUsage } from '@/hooks/use-login-usage'

//State
import { useLinkOnline } from '@/states/link/link.state.hook'

//Type
import type { UsageListProps, UsageScope } from '../types'

/**
 * Plan usage by account: the accounts a workspace runs under or every one there is, each login's
 * windows as bars, and a way to have the computer read them afresh. Every account's is only asked
 * for once it is looked at.
 */
export const UsageList = (props: UsageListProps) => {
  const styles = useThemedStyles(makeStyles)
  const logins = props.logins
  const online = useLinkOnline()
  const [scope, setScope] = useState<UsageScope>('workspace')
  const all = scope === 'all'
  const read = useLoginUsage(logins, all)
  const usage = read.usage

  const groups = useMemo(() => toAccounts(usage, logins, all), [usage, logins, all])

  const handleScope = useCallback((id: string) => setScope(id as UsageScope), [])

  return (
    <View style={styles.root}>
      <View style={props.bare && styles.inset}>
        <Segmented options={USAGE.scopes} value={scope} onChange={handleScope} />
      </View>
      {groups.length === 0 ? (
        <Text variant="bodySm" tone="muted" style={styles.message}>
          {!online
            ? USAGE.offline
            : read.loaded || logins.length === 0
              ? USAGE.empty
              : USAGE.loading}
        </Text>
      ) : (
        groups.map((group) => (
          <AccountUsageCard
            key={getAccountKey(group)}
            group={group}
            now={props.now}
            bare={props.bare}
          />
        ))
      )}
      <View style={[styles.actions, props.bare && styles.inset]}>
        <Button
          label={read.refreshing ? USAGE.again.busy : USAGE.again.label}
          variant="secondary"
          size="sm"
          disabled={read.refreshing || !online}
          onPress={read.refresh}
        />
      </View>
    </View>
  )
}

const makeStyles = defineStyles((theme) => ({
  root: { gap: theme.spacing.md },
  inset: { paddingHorizontal: theme.spacing.md },
  message: { padding: theme.spacing.lg, textAlign: 'center' },
  actions: { flexDirection: 'row' },
}))
