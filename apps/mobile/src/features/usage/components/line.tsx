import { workspaceLogins } from '@soromi/core'
import { useCallback, useMemo, useState } from 'react'
import { Pressable, View } from 'react-native'

//Components
import { Icon, PeakUsage, ProviderMark, Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Components
import { UsageSheet } from './sheet'

//Constants
import { USAGE } from '../constants/usage'

//Helpers
import { getLineLabel, getPeak } from '../helpers'

//Hooks
import { useClock } from '@/hooks/use-clock'
import { useLoginUsage } from '@/hooks/use-login-usage'

//State
import { useDaemonSession, useDaemonWorkspace } from '@/states/daemon/daemon.state.hook'

//Type
import type { PressableStateCallbackType } from 'react-native'
import type { UsageLineProps } from '../types'

/**
 * Under a chat's box, as the desktop's status bar has it: the account and agent the session runs
 * on, and how full its fullest window is. A tap brings up all of it on a sheet, over the chat.
 */
export const UsageLine = (props: UsageLineProps) => {
  const styles = useThemedStyles(makeStyles)
  const workspace = useDaemonWorkspace(props.workspace)
  const session = useDaemonSession(props.session)
  const now = useClock()
  const [open, setOpen] = useState(false)

  const logins = useMemo(() => workspaceLogins(workspace), [workspace])
  const usage = useLoginUsage(logins).usage
  const current = useMemo(
    () => (session ? workspaceLogins({ accounts: [], sessions: [session] })[0] : undefined),
    [session],
  )
  const peak = getPeak(usage, current)

  const handleOpen = useCallback(() => setOpen(true), [])
  const handleClose = useCallback(() => setOpen(false), [])

  const getStyle = useCallback(
    (state: PressableStateCallbackType) => [styles.row, state.pressed && styles.pressed],
    [styles],
  )

  if (!current) return null

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={getLineLabel(current, peak)}
        accessibilityHint={USAGE.line.hint}
        style={getStyle}
        onPress={handleOpen}
      >
        <Icon name="chart" size={13} />
        <Text variant="caption" tone="muted">
          {USAGE.title}
        </Text>
        <ProviderMark provider={current.agent} size={11} />
        <Text variant="caption" tone="body" numberOfLines={1} style={styles.account}>
          {current.account}
        </Text>
        {peak !== null && <PeakUsage percent={peak} />}
        <View style={styles.spacer} />
        <Icon name="chevron-up" size={13} />
      </Pressable>
      <UsageSheet visible={open} logins={logins} now={now} onClose={handleClose} />
    </>
  )
}

const makeStyles = defineStyles((theme) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    paddingHorizontal: theme.spacing.sm,
    paddingTop: theme.spacing.sm,
    paddingBottom: theme.spacing.xs,
    borderRadius: theme.borderRadius.sm,
  },
  account: { flexShrink: 1 },
  spacer: { flex: 1 },
  pressed: { backgroundColor: theme.surface.raised },
}))
