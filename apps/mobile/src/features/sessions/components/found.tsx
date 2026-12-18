import { searchSessions } from '@soromi/core'
import { useMemo } from 'react'

//Components
import { Text } from '@/components'

//Config
import { defineStyles, useThemedStyles } from '@/config/theme'

//Components
import { FoundRow } from './found-row'

//Constants
import { SESSIONS } from '../constants/sessions'

//Helpers
import { getFoundKey, getWorkspaceColor } from '../helpers'

//Type
import type { FoundListProps } from '../types'

/** The sessions a search finds, in place of the workspaces while something is searched for. */
export const FoundList = (props: FoundListProps) => {
  const styles = useThemedStyles(makeStyles)
  const workspaces = props.workspaces
  const query = props.query

  const rows = useMemo(
    () =>
      searchSessions(workspaces, query).map((found) => ({
        found,
        color: getWorkspaceColor(workspaces, found.workspace),
        peers: workspaces.find((one) => one.name === found.workspace)?.sessions ?? [],
      })),
    [workspaces, query],
  )

  if (rows.length === 0) {
    return (
      <Text variant="bodySm" tone="muted" style={styles.none}>
        {SESSIONS.search.none}
      </Text>
    )
  }

  return rows.map((row) => (
    <FoundRow
      key={getFoundKey(row.found)}
      found={row.found}
      peers={row.peers}
      color={row.color}
      now={props.now}
      onMenu={props.onMenu}
    />
  ))
}

const makeStyles = defineStyles((theme) => ({
  none: { padding: theme.spacing.xl, textAlign: 'center' },
}))
