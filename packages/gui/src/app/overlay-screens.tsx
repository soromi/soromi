import { lazy, Suspense } from 'react'

//Utils
import { assertNever } from '@/lib/assert-never'

//Components
import { AgentLogPanel } from '@/features/agents/agent-log-panel'
import { FilePreview } from '@/features/files/file-preview'
import { DiffPreview } from '@/features/git/diff-preview'
import { CreateSpaceOverlay } from '@/features/welcome/welcome'

//Types
import type { Overlay } from '@/stores/app-store'

// The screens that are opened now and then, and are large: each is fetched the first time it is
// asked for, so the window does not wait on them to start.
const Conversations = lazy(() =>
  import('@/features/conversations/conversations').then((m) => ({ default: m.Conversations })),
)
const Settings = lazy(() =>
  import('@/features/settings/settings').then((m) => ({ default: m.Settings })),
)
const WorkspaceSettings = lazy(() =>
  import('@/features/workspaces/workspace-settings').then((m) => ({
    default: m.WorkspaceSettings,
  })),
)

/**
 * Maps an overlay to its screen. The `assertNever` default makes a new overlay type a
 * compile error until it is handled here.
 */
export function OverlayScreen({ overlay }: { overlay: Overlay }) {
  switch (overlay.type) {
    case 'file':
      return <FilePreview overlay={overlay} />
    case 'diff':
      return <DiffPreview overlay={overlay} />
    case 'agent':
      return <AgentLogPanel overlay={overlay} />
    case 'create-space':
      return <CreateSpaceOverlay />
    case 'settings':
      return (
        <Suspense fallback={null}>
          <Settings at={overlay.at} />
        </Suspense>
      )
    case 'workspace-settings':
      return (
        <Suspense fallback={null}>
          <WorkspaceSettings workspace={overlay.workspace} />
        </Suspense>
      )
    case 'conversations':
      return (
        <Suspense fallback={null}>
          <Conversations workspace={overlay.workspace} />
        </Suspense>
      )
    default:
      return assertNever(overlay)
  }
}
