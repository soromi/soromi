import { groupIntegrations } from '@soromi/core'
import { useMemo } from 'react'

//Components
import { Card } from '@/components'

//Components
import { OtherGroup } from './other-group'

//Type
import type { OthersProps } from '../types'

/** What an account's agents also have without it being the account's: from projects, claude.ai and
 * plugins, each on its own. */
export const OtherIntegrations = (props: OthersProps) => {
  const items = props.items
  const groups = useMemo(() => groupIntegrations(items), [items])

  if (groups.length === 0) return null

  return (
    <Card>
      {groups.map((group) => (
        <OtherGroup key={group.scope} scope={group.scope} label={group.label} items={group.items} />
      ))}
    </Card>
  )
}
