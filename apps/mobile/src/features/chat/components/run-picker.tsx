import { agentOptionKey, agentOptionsFor, isCurrentAgent } from '@soromi/core'
import { useCallback, useMemo, useState } from 'react'
import { Alert } from 'react-native'

//Components
import { Chip, ProviderMark, Sheet } from '@/components'

//Components
import { HandOverSheet } from './hand-over'
import { RunAccount } from './run-account'
import { RunModels } from './run-models'

//Constants
import { CHAT } from '../constants/chat'

//Helpers
import { getRunLabel, getSwitchMessage } from '../helpers'

//Services
import { LinkService } from '@/services/link'

//State
import {
  useDaemonAccounts,
  useDaemonBindings,
  useDaemonModels,
} from '@/states/daemon/daemon.state.hook'

//Type
import type { RunPickerProps } from '../types'

/**
 * What the chat runs as, in one chip as the desktop has it: its agent, model, reasoning effort and
 * account. Behind it, the account (the workspace's other agents to switch to, which is a new
 * conversation, and handing this one over to another account of the same agent), then the models,
 * then the effort for a model that takes one.
 */
export const RunPicker = (props: RunPickerProps) => {
  const [open, setOpen] = useState(false)
  const [handing, setHanding] = useState(false)
  const bindings = useDaemonBindings(props.session)
  const profiles = useDaemonAccounts()
  const models = useDaemonModels(props.agent)
  const session = props.session
  const agent = props.agent
  const account = props.account

  // Only the agents this workspace binds, as on the desktop: another provider is bound there first.
  const options = useMemo(
    () => agentOptionsFor(bindings ?? [], profiles, false),
    [bindings, profiles],
  )
  const agents = useMemo(() => options.filter((option) => option.agent !== agent), [options, agent])
  const accounts = useMemo(
    () =>
      options.filter((option) => option.agent === agent && !isCurrentAgent(option, agent, account)),
    [options, agent, account],
  )

  const mark = useMemo(() => <ProviderMark provider={agent} />, [agent])

  const handleOpen = useCallback(() => setOpen(true), [])
  const handleClose = useCallback(() => setOpen(false), [])

  const handleAgent = useCallback(
    (key: string) => {
      const option = agents.find((one) => agentOptionKey(one.agent, one.account) === key)
      setOpen(false)
      if (!option) return
      Alert.alert(CHAT.agent.confirm.title, getSwitchMessage(option), [
        { text: CHAT.agent.confirm.cancel, style: 'cancel' },
        {
          text: CHAT.agent.confirm.confirm,
          style: 'destructive',
          onPress: () =>
            LinkService.send({
              type: 'set-session-agent',
              session,
              agent: option.agent,
              account: option.account,
            }),
        },
      ])
    },
    [agents, session],
  )

  const handleHandOver = useCallback(() => {
    setOpen(false)
    // The sheet goes first: iOS shows no other over one still leaving.
    setTimeout(() => setHanding(true), CHAT.run.sheetDelayMs)
  }, [])
  const handleHandOverClose = useCallback(() => setHanding(false), [])

  const changeable = (models && models.models.length > 0) || agents.length + accounts.length > 0

  return (
    <>
      <Chip
        filled
        leading={mark}
        label={getRunLabel(models, props.model, props.effort, account)}
        disabled={!props.enabled}
        onPress={changeable ? handleOpen : undefined}
      />
      <Sheet visible={open} title={CHAT.run.title} onClose={handleClose}>
        <RunAccount
          agent={agent}
          account={account}
          agents={agents}
          handable={accounts.length > 0}
          onAgent={handleAgent}
          onHandOver={handleHandOver}
        />
        {models && models.models.length > 0 && (
          <RunModels session={session} models={models} model={props.model} effort={props.effort} />
        )}
      </Sheet>
      <HandOverSheet
        visible={handing}
        session={session}
        workspace={props.workspace}
        agent={agent}
        account={account}
        options={accounts}
        onClose={handleHandOverClose}
      />
    </>
  )
}
