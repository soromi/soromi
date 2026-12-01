import { accountFolder, accountNameProblem, agentLabel, withLogin } from '@soromi/core'
import { useCallback, useMemo, useState } from 'react'
import { View } from 'react-native'

//Components
import { Button, Input, Segmented, Sheet, Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Constants
import { WORKSPACES } from '../constants/workspaces'

//Services
import { LinkService } from '@/services/link'

//State
import { useDaemonAccounts } from '@/states/daemon/daemon.state.hook'

//Type
import type { AccountFolder, NewAccountProps } from '../types'

/**
 * Makes an account on the computer from the phone, for one agent: a name, and where its login is
 * kept, a folder of its own (signed in to once it is made) or one the agent already signs in
 * with. A name an account has already adds the agent to that account.
 */
export const NewAccountSheet = (props: NewAccountProps) => {
  const styles = useThemedStyles(makeStyles)
  const profiles = useDaemonAccounts()
  const [name, setName] = useState('')
  const [folder, setFolder] = useState<AccountFolder>('new')
  const [existing, setExisting] = useState('')
  const copy = WORKSPACES.newAccount
  const agent = props.agent
  const onCreated = props.onCreated

  const trimmed = name.trim()
  const problem = trimmed ? accountNameProblem(trimmed) : null
  const merges = useMemo(
    () => (profiles ?? []).some((profile) => profile.name === trimmed),
    [profiles, trimmed],
  )
  const configDir = folder === 'new' ? accountFolder(trimmed || '…', agent) : existing.trim()
  const ready = trimmed !== '' && problem === null && configDir !== ''

  const handleFolder = useCallback((id: string) => setFolder(id as AccountFolder), [])

  const handleCreate = useCallback(() => {
    if (!ready) return
    LinkService.send({
      type: 'save-account',
      profile: withLogin(profiles ?? [], trimmed, agent, configDir),
    })
    setName('')
    setExisting('')
    setFolder('new')
    onCreated(trimmed)
  }, [ready, profiles, trimmed, agent, configDir, onCreated])

  return (
    <Sheet visible={props.visible} title={copy.title(agentLabel(agent))} onClose={props.onClose}>
      <View style={styles.body}>
        <View style={styles.field}>
          <Text variant="label" tone="muted">
            {copy.name}
          </Text>
          <Input
            value={name}
            placeholder={copy.namePlaceholder}
            autoCapitalize="none"
            autoCorrect={false}
            onChangeText={setName}
          />
          {problem && (
            <Text variant="caption" tone="danger">
              {problem}
            </Text>
          )}
          {!problem && merges && (
            <Text variant="caption" tone="muted">
              {copy.merges(agentLabel(agent))}
            </Text>
          )}
        </View>

        <View style={styles.field}>
          <Text variant="label" tone="muted">
            {copy.folder}
          </Text>
          <Segmented options={copy.folders} value={folder} onChange={handleFolder} />
          {folder === 'new' ? (
            <Text variant="caption" tone="muted">
              {copy.newHint(configDir)}
            </Text>
          ) : (
            <>
              <Input
                mono
                value={existing}
                placeholder={copy.existingPlaceholder}
                autoCapitalize="none"
                autoCorrect={false}
                onChangeText={setExisting}
              />
              <Text variant="caption" tone="muted">
                {copy.existingHint}
              </Text>
            </>
          )}
        </View>

        <Button label={copy.create} disabled={!ready} onPress={handleCreate} />
      </View>
    </Sheet>
  )
}

const makeStyles = defineStyles((theme) => ({
  body: {
    gap: theme.spacing.md,
    paddingHorizontal: theme.spacing.md,
    paddingBottom: theme.spacing.sm,
  },
  field: { gap: theme.spacing.xs },
}))
