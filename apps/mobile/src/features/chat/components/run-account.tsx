import { agentOptionKey } from '@soromi/core'
import { useCallback, useState } from 'react'
import { View } from 'react-native'

//Components
import { Option, ProviderMark } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Constants
import { CHAT } from '../constants/chat'

//Helpers
import { animateFold } from '@/hooks/fold'
import { getAgentName } from '../helpers'

//Type
import type { RunAccountProps } from '../types'

/**
 * The account a chat runs under, at the top of what it runs as. A tap unfolds the workspace's
 * other agents, and under it is the way to hand the conversation over to another account.
 */
export const RunAccount = (props: RunAccountProps) => {
  const styles = useThemedStyles(makeStyles)
  const [open, setOpen] = useState(false)
  const switchable = props.agents.length > 0

  const handleToggle = useCallback(() => {
    animateFold()
    setOpen((current) => !current)
  }, [])

  return (
    <View style={styles.root}>
      <Option
        value="account"
        label={props.account}
        hint={switchable ? CHAT.run.account : undefined}
        leading={<ProviderMark provider={props.agent} size={20} />}
        chevron={switchable ? (open ? 'up' : 'down') : undefined}
        disabled={!switchable}
        onSelect={handleToggle}
      />
      {open &&
        props.agents.map((option) => (
          <Option
            key={agentOptionKey(option.agent, option.account)}
            value={agentOptionKey(option.agent, option.account)}
            label={getAgentName(option)}
            hint={CHAT.run.fresh}
            leading={<ProviderMark provider={option.agent} size={20} />}
            onSelect={props.onAgent}
          />
        ))}
      {props.handable && (
        <Option
          value="hand-over"
          label={CHAT.handOver.open}
          tone="body"
          onSelect={props.onHandOver}
        />
      )}
    </View>
  )
}

const makeStyles = defineStyles((theme) => ({
  root: {
    paddingBottom: theme.spacing.xs,
    borderBottomWidth: theme.borderWidth.hairline,
    borderBottomColor: theme.border.default,
  },
}))
