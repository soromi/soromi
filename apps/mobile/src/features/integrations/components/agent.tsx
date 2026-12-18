import { agentLabel, isIntegrationAgent } from '@soromi/core'
import { View } from 'react-native'

//Components
import { Badge, Card, ProviderMark, Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Components
import { AccountIntegrations } from './account'

//Constants
import { INTEGRATIONS } from '../constants/integrations'

//Type
import type { AgentIntegrationsProps } from '../types'

/** What one of a workspace's agents can use: a card, with each account it runs under here. */
export const AgentIntegrations = (props: AgentIntegrationsProps) => {
  const styles = useThemedStyles(makeStyles)
  const agent = props.agent
  const accounts = props.accounts

  return (
    <Card>
      <View key="head" style={styles.head}>
        <ProviderMark provider={agent} size={18} />
        <Text variant="bodySemiBold" style={styles.name}>
          {agentLabel(agent)}
        </Text>
        <Badge
          label={accounts.length === 1 ? accounts[0] : INTEGRATIONS.accounts(accounts.length)}
        />
      </View>
      {isIntegrationAgent(agent) ? (
        accounts.map((account) => (
          <AccountIntegrations
            key={account}
            workspace={props.workspace}
            agent={agent}
            account={account}
            head={accounts.length > 1}
          />
        ))
      ) : (
        <Text key="none" variant="bodySm" tone="muted" style={styles.none}>
          {INTEGRATIONS.unmanaged(agentLabel(agent))}
        </Text>
      )}
    </Card>
  )
}

const makeStyles = defineStyles((theme) => ({
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    minHeight: theme.control.md,
    paddingHorizontal: theme.spacing.md,
  },
  name: { flex: 1 },
  none: { padding: theme.spacing.md },
}))
