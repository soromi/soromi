import { useCallback, useState } from 'react'

//Components
import { ActionRow, Option, Sheet } from '@/components'

//Components
import { NewAccountSheet } from './new-account'

//Constants
import { WORKSPACES } from '../constants/workspaces'

//Type
import type { AddAccountProps } from '../types'

/**
 * The last row of an agent's card: binds it to one more of the accounts that configure it, or to
 * a new one, made on the computer from here. With none to pick, it goes straight to making one.
 */
export const AddAccount = (props: AddAccountProps) => {
  const [open, setOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const onAdd = props.onAdd
  const agent = props.agent
  const spare = props.spare.length

  const handleOpen = useCallback(() => (spare > 0 ? setOpen(true) : setCreating(true)), [spare])
  const handleClose = useCallback(() => setOpen(false), [])
  const handleSelect = useCallback(
    (account: string) => {
      setOpen(false)
      if (account === WORKSPACES.newAccount.value) {
        // The list goes first: iOS shows no other sheet over one still leaving.
        setTimeout(() => setCreating(true), WORKSPACES.newAccount.sheetDelayMs)
        return
      }
      onAdd(agent, account)
    },
    [onAdd, agent],
  )

  const handleCreated = useCallback(
    (account: string) => {
      setCreating(false)
      onAdd(agent, account)
    },
    [onAdd, agent],
  )

  const handleCreateClose = useCallback(() => setCreating(false), [])

  return (
    <>
      <ActionRow icon="plus" label={WORKSPACES.settings.addAccount} onPress={handleOpen} />
      <Sheet visible={open} title={WORKSPACES.settings.addAccount} onClose={handleClose}>
        {props.spare.map((account) => (
          <Option key={account} value={account} label={account} onSelect={handleSelect} />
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
    </>
  )
}
