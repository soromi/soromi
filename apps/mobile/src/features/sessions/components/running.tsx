import { runningSessions, sessionStatus } from '@soromi/core'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Pressable } from 'react-native'

//Components
import { Icon, Sheet, StatusDot, Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Components
import { RunningRow } from './running-row'

//Constants
import { SESSIONS } from '../constants/sessions'

//Helpers
import { getFoundKey, getWorkspaceColor } from '../helpers'

//Hooks
import { useOpenSession } from '@/hooks/use-open-session'

//Type
import type { PressableStateCallbackType } from 'react-native'
import type { RunningProps } from '../types'

/**
 * How many sessions are at work, over every workspace, as the desktop's status bar has it. A tap
 * lists them, the one at it longest first. Not there while none is.
 */
export const RunningLine = (props: RunningProps) => {
  const styles = useThemedStyles(makeStyles)
  const workspaces = props.workspaces
  const open = useOpenSession()
  const [shown, setShown] = useState(false)
  const [now, setNow] = useState(() => Date.now() / 1000)

  const rows = useMemo(
    () =>
      runningSessions(workspaces, sessionStatus).map((found) => ({
        found,
        color: getWorkspaceColor(workspaces, found.workspace),
        peers: workspaces.find((one) => one.name === found.workspace)?.sessions ?? [],
      })),
    [workspaces],
  )

  // Counted to the second, so only while it is looked at.
  useEffect(() => {
    if (!shown) return
    setNow(Date.now() / 1000)
    const timer = setInterval(() => setNow(Date.now() / 1000), SESSIONS.running.tickMs)

    return () => clearInterval(timer)
  }, [shown])

  const handleOpen = useCallback(() => setShown(true), [])
  const handleClose = useCallback(() => setShown(false), [])
  const handleSession = useCallback(
    (id: string) => {
      setShown(false)
      open(id)
    },
    [open],
  )

  const getStyle = useCallback(
    (state: PressableStateCallbackType) => [styles.row, state.pressed && styles.pressed],
    [styles],
  )

  if (rows.length === 0 && !shown) return null

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityHint={SESSIONS.running.hint}
        style={getStyle}
        onPress={handleOpen}
      >
        <StatusDot status="thinking" />
        <Text variant="bodySm" tone="warn" style={styles.label}>
          {`${rows.length} ${rows.length === 1 ? SESSIONS.running.one : SESSIONS.running.many}`}
        </Text>
        <Icon name="chevron-up" size={14} />
      </Pressable>
      <Sheet visible={shown} title={SESSIONS.running.title} onClose={handleClose}>
        {rows.map((row) => (
          <RunningRow
            key={getFoundKey(row.found)}
            found={row.found}
            peers={row.peers}
            color={row.color}
            now={now}
            onOpen={handleSession}
          />
        ))}
      </Sheet>
    </>
  )
}

const makeStyles = defineStyles((theme) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm2,
    minHeight: theme.control.sm,
    marginHorizontal: theme.spacing.md,
    marginTop: theme.spacing.sm,
    paddingHorizontal: theme.spacing.sm2,
    borderRadius: theme.borderRadius.lg,
  },
  pressed: { backgroundColor: theme.surface.raised },
  label: { flex: 1 },
}))
