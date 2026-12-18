import { useEffect, useMemo, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'

//Packages
import { useClientStore, useTransport } from '@soromi/client'
import { ConfirmDialog, FileTree as FileTreeView, cn, flattenTree } from '@soromi/ui'

//Store
import { useAppStore } from '@/stores/app-store'

//Utils
import { copyText, revealInFinder } from '@/lib/host'

//Constants
import { isDesktop } from '@/config'

//Types
import type { FileNode } from '@soromi/ui'
import type { MouseEvent as ReactMouseEvent } from 'react'

/** Shared style for a right-click menu item. */
const MENU_ITEM =
  'block w-full cursor-pointer appearance-none rounded-md border-none bg-transparent px-2.5 py-1.5 text-left text-[13px] text-[var(--soromi-text)] hover:bg-[var(--soromi-bg-hover)]'

interface MenuTarget {
  x: number
  y: number
  path: string
  name: string
  type: 'file' | 'dir'
}

/** Read-only project tree for the active workspace, lazy-loaded per folder from the daemon. */
export function FileTree() {
  const transport = useTransport()
  const { active, listings, expanded, selectedFile } = useAppStore(
    useShallow((s) => {
      const top = s.overlays.at(-1)
      return {
        active: s.active,
        listings: s.active ? s.treeListings[s.active] : undefined,
        expanded: s.active ? s.treeExpanded[s.active] : undefined,
        selectedFile: top?.type === 'file' ? top.path : undefined,
      }
    }),
  )
  const { toggleTreeNode, openFile } = useAppStore(
    useShallow((s) => ({ toggleTreeNode: s.toggleTreeNode, openFile: s.openFile })),
  )
  const [menu, setMenu] = useState<MenuTarget | null>(null)
  const [trashTarget, setTrashTarget] = useState<MenuTarget | null>(null)

  // The listings asked for and not yet answered, as `workspace\0path`: every listing that arrives
  // runs the effects below again, and a folder still waiting for its own is not asked for twice.
  // A new link starts over: what was asked on the old one may never be answered.
  const asked = useRef(new Set<string>())
  useEffect(() => transport.onOpen(() => asked.current.clear()), [transport])

  // Fetch the root listing whenever it is missing (on first show, and again after the cache is
  // cleared), and the children of any directory that is expanded but not yet listed (first expand,
  // or after the cache was cleared while it stayed open). Cached listings persist per workspace, so
  // switching back is instant.
  useEffect(() => {
    if (!active) return
    const open = Object.entries(expanded ?? {})
      .filter(([, isOpen]) => isOpen)
      .map(([path]) => path)
    for (const path of ['', ...open]) {
      const key = `${active}\0${path}`
      if (listings?.[path] !== undefined) {
        // Answered: were it cleared later, it is asked for again.
        asked.current.delete(key)
      } else if (!asked.current.has(key)) {
        asked.current.add(key)
        transport.send({ type: 'list-dir', workspace: active, path })
      }
    }
  }, [active, expanded, listings, transport])

  const nodes = useMemo(
    () =>
      flattenTree({
        listings: listings ?? {},
        expanded: expanded ?? {},
        selected: selectedFile,
      }),
    [listings, expanded, selectedFile],
  )

  if (!active) {
    return (
      <div className="px-2 py-1 text-[var(--soromi-text-faint)]">
        Open a workspace to see its folders.
      </div>
    )
  }

  const onOpenFile = (path: string) => {
    openFile(active, path)
    transport.send({ type: 'read-file', workspace: active, path })
  }
  const onContextMenu = (event: ReactMouseEvent, node: FileNode) => {
    event.preventDefault()
    setMenu({
      x: event.clientX,
      y: event.clientY,
      path: node.path,
      name: node.name,
      type: node.type,
    })
  }

  return (
    <>
      <FileTreeView
        nodes={nodes}
        onToggleDir={(path) => toggleTreeNode(active, path)}
        onOpenFile={onOpenFile}
        onContextMenu={onContextMenu}
        emptyLabel="No folders."
      />
      {menu && (
        <ContextMenu
          workspace={active}
          menu={menu}
          onTrash={() => setTrashTarget(menu)}
          onClose={() => setMenu(null)}
        />
      )}
      <ConfirmDialog
        open={trashTarget !== null}
        onOpenChange={(open) => !open && setTrashTarget(null)}
        title={trashTarget?.type === 'dir' ? 'Move folder to Trash' : 'Move file to Trash'}
        destructive
        confirmLabel="Move to Trash"
        onConfirm={() => {
          if (trashTarget)
            transport.send({ type: 'trash-path', workspace: active, path: trashTarget.path })
          setTrashTarget(null)
        }}
      >
        Move "{trashTarget?.name}"{trashTarget?.type === 'dir' ? ' and everything in it' : ''} to
        the Trash? You can restore it from there.
      </ConfirmDialog>
    </>
  )
}

/** The custom right-click popup: copy/reveal actions, moving to the Trash, removing a folder. */
function ContextMenu({
  workspace,
  menu,
  onTrash,
  onClose,
}: {
  workspace: string
  menu: MenuTarget
  /** Asks to move the path to the Trash (the caller confirms first). */
  onTrash: () => void
  onClose: () => void
}) {
  const transport = useTransport()
  const summary = useClientStore((s) => s.workspaces.find((w) => w.name === workspace))
  const resetTree = useAppStore((s) => s.resetTree)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const absolute = summary ? `${summary.root}/${menu.path}` : menu.path
  // A workspace folder is a top-level node whose path is one of the declared folders (never `.`).
  const isWorkspaceFolder = (summary?.folders ?? []).includes(menu.path) && menu.path !== '.'
  const canRemoveFolder = isWorkspaceFolder && (summary?.folders.length ?? 0) > 1

  // A workspace folder can only leave the workspace; anything inside it can go to the Trash.
  const danger = isWorkspaceFolder
    ? canRemoveFolder
      ? { label: 'Remove from workspace', action: () => removeFolder() }
      : null
    : { label: 'Move to Trash', action: onTrash }

  const run = (action: () => void) => {
    action()
    onClose()
  }
  const removeFolder = () => {
    if (!summary) return
    const folders = summary.folders.filter((folder) => folder !== menu.path)
    transport.send({
      type: 'update-space',
      workspace,
      accounts: summary.accounts,
      folders,
      instructions: summary.instructions ?? undefined,
    })
    resetTree(workspace)
  }

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: backdrop dismissal; Escape is handled above.
    // biome-ignore lint/a11y/noStaticElementInteractions: an invisible click-away backdrop, not a control.
    <div
      className="fixed inset-0 z-[var(--z-context-menu)]"
      onClick={onClose}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div
        className="fixed min-w-[180px] select-none rounded-lg border border-[var(--soromi-border)] bg-[var(--soromi-bg-sidebar)] p-1 [box-shadow:var(--soromi-shadow-popover)]"
        style={{ top: menu.y, left: menu.x }}
      >
        <button type="button" className={MENU_ITEM} onClick={() => run(() => copyText(absolute))}>
          Copy path
        </button>
        <button type="button" className={MENU_ITEM} onClick={() => run(() => copyText(menu.path))}>
          Copy relative path
        </button>
        {isDesktop && (
          <button
            type="button"
            className={MENU_ITEM}
            onClick={() => run(() => revealInFinder(absolute))}
          >
            Reveal in Finder
          </button>
        )}
        {danger && (
          <>
            <div className="my-1 h-px bg-[var(--soromi-border)]" />
            <button
              type="button"
              className={cn(MENU_ITEM, 'text-[var(--soromi-danger)]')}
              onClick={() => run(danger.action)}
            >
              {danger.label}
            </button>
          </>
        )}
      </div>
    </div>
  )
}
