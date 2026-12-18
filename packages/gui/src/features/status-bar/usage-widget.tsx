import { useState } from 'react'

//Packages
import { useClientStore, useLoginUsage, workspaceLogins } from '@soromi/client'
import { UsageWidget as UsageWidgetView } from '@soromi/ui'

//Store
import { useAppStore } from '@/stores/app-store'

/**
 * Usage at the left of the status bar: the plan the session in front runs under, and the others'.
 * Every account's is only asked for once it is looked at.
 */
export function UsageWidget() {
  const active = useAppStore((s) => s.active)
  const sessionId = useAppStore((s) => (active ? s.activeSession[active] : undefined))
  const workspace = useClientStore((s) => s.workspaces.find((one) => one.name === active))
  const [all, setAll] = useState(false)
  const logins = workspaceLogins(workspace)
  const { usage, loading, refresh } = useLoginUsage(logins, all)

  const session = workspace?.sessions.find((one) => one.id === sessionId)
  const current = session
    ? (workspaceLogins({ accounts: [], sessions: [session] })[0] ?? null)
    : (logins[0] ?? null)

  return (
    <UsageWidgetView
      usage={usage}
      current={current}
      workspace={logins}
      all={all}
      onAll={setAll}
      loading={loading}
      disabled={!active}
      onRefresh={refresh}
    />
  )
}
