import {
  createSpaceMessage,
  freeColor,
  newAgentAccounts,
  newAgentRows,
  newWorkspaceLacks,
  withNewAgent,
} from '@soromi/core'
import { Stack, useRouter } from 'expo-router'
import { useCallback, useMemo, useState } from 'react'
import { ScrollView, View } from 'react-native'

//Components
import { Button, Card, Input, KeyboardView, Text } from '@/components'

//Config
import { layout } from '@/config/layout'
import { defineStyles, useThemedStyles } from '@/config/theme'

//Features
import { LinkBanner } from '@/features/layout/components/link-banner'
import { ColorField } from '@/features/workspaces/components/color-field'
import { Field } from '@/features/workspaces/components/field'
import { FoldersField } from '@/features/workspaces/components/folders-field'
import { NewAgentRow } from '@/features/workspaces/components/new-agent'

//Constants
import { WORKSPACES } from '@/features/workspaces/constants/workspaces'

//Helpers
import { getHeaderTitle } from '@/features/layout/helpers'
import { getNamed } from '@/features/workspaces/helpers'

//Hooks
import { useSpaceRequest } from '@/features/workspaces/hooks/use-space-request'
import { useAccounts } from '@/hooks/use-accounts'
import { useLogins } from '@/hooks/use-logins'

//State
import { useDaemonWorkspaces } from '@/states/daemon/daemon.state.hook'
import { useWorkspaceFolderListing } from '@/states/workspace/workspace.state.hook'

//Type
import type { NewAgents } from '@soromi/core'

/**
 * A new workspace on the computer, set up from here: the folders it is made of (picked from the
 * computer's), what it is called and the colour it wears, and which agents work in it under which
 * accounts. A folder that describes a workspace of its own (`soromi.space.json`) can be used as it
 * says instead.
 */
export const NewWorkspaceScreen = () => {
  const styles = useThemedStyles(makeStyles)
  const router = useRouter()
  const profiles = useAccounts()
  const status = useLogins(profiles)
  const workspaces = useDaemonWorkspaces()
  const listing = useWorkspaceFolderListing()
  const request = useSpaceRequest()
  const send = request.send
  const copy = WORKSPACES.create

  const [name, setName] = useState('')
  const [folders, setFolders] = useState<string[]>([])
  const [picked, setPicked] = useState<string | null>(null)
  const [agents, setAgents] = useState<NewAgents>({})

  const names = useMemo(() => workspaces.map((workspace) => workspace.name), [workspaces])
  // A colour no other workspace has, until one is picked.
  const color = picked ?? freeColor(workspaces)
  const rows = useMemo(() => newAgentRows(profiles, status, agents), [profiles, status, agents])
  const accounts = useMemo(() => newAgentAccounts(rows), [rows])
  const lacks = newWorkspaceLacks({ name, folders, accounts }, workspaces)
  // The one folder picked holds a workspace's own description: it can be used as it says.
  const describes = folders.length === 1 && listing?.path === folders[0] && listing.spaceFile

  const handleFolders = useCallback(
    (next: string[]) => {
      // Named after its first folder until it is named.
      setName((current) => getNamed(current, folders, next))
      setFolders(next)
    },
    [folders],
  )

  const handleAgent = useCallback(
    (agent: string, change: { on?: boolean; account?: string }) =>
      setAgents((current) => withNewAgent(rows, current, agent, change)),
    [rows],
  )

  const handleDone = useCallback(() => router.back(), [router])

  const handleCreate = useCallback(() => {
    const [lead] = accounts
    if (!lead) return
    const message = createSpaceMessage({
      name,
      folders,
      agent: lead.agent,
      account: lead.id,
      accounts,
      color,
    })
    if (message) send(message, handleDone)
  }, [name, folders, accounts, color, send, handleDone])

  const handleImport = useCallback(() => {
    const dir = folders[0]
    if (dir) send({ type: 'open-workspace', dir }, handleDone)
  }, [folders, send, handleDone])

  const options = useMemo(() => getHeaderTitle(WORKSPACES.create.title), [])

  return (
    <KeyboardView style={styles.root}>
      <Stack.Screen options={options} />
      <LinkBanner />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text variant="bodySm" tone="muted">
          {copy.about}
        </Text>
        <Field label={copy.name}>
          <Input
            value={name}
            placeholder={copy.namePlaceholder}
            autoCapitalize="none"
            autoCorrect={false}
            onChangeText={setName}
          />
        </Field>
        <Field label={WORKSPACES.color.title}>
          <ColorField name={name.trim()} names={names} color={color} onChange={setPicked} />
        </Field>
        <Field label={copy.folders}>
          <FoldersField folders={folders} onChange={handleFolders} />
        </Field>
        {describes && (
          <Field label={copy.importFile} hint={copy.importHint}>
            <Button
              variant="secondary"
              label={copy.importFile}
              disabled={request.pending}
              onPress={handleImport}
            />
          </Field>
        )}
        <Field label={copy.agents} hint={copy.agentsHint}>
          <Card>
            {rows.map((row) => (
              <NewAgentRow key={row.agent} row={row} onChange={handleAgent} />
            ))}
          </Card>
        </Field>
        {request.error && (
          <Text variant="bodySm" tone="danger">
            {request.error}
          </Text>
        )}
        <View style={styles.submit}>
          <Button
            label={request.pending ? copy.pending : copy.submit}
            disabled={lacks !== null || request.pending}
            onPress={handleCreate}
          />
          {lacks && (
            <Text variant="caption" tone="muted" style={styles.lacks}>
              {lacks}
            </Text>
          )}
        </View>
      </ScrollView>
    </KeyboardView>
  )
}

const makeStyles = defineStyles((theme) => ({
  root: { flex: 1, backgroundColor: theme.surface.page },
  // A form is read in a column: on a wide screen it stops growing and sits in the middle.
  content: {
    width: '100%',
    maxWidth: layout.sheet,
    alignSelf: 'center',
    gap: theme.spacing.lg,
    padding: theme.spacing.lg,
  },
  submit: { gap: theme.spacing.sm },
  lacks: { textAlign: 'center' },
}))
