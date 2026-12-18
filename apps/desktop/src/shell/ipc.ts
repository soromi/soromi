// The IPC surface the renderer's host layer (`packages/gui/src/lib/host.ts`) calls through the
// preload bridge (`packages/gui/src/lib/host.ts`).

import { isAbsolute } from 'node:path'
import { app, dialog, ipcMain, nativeImage, shell } from 'electron'
import { applyAppearance, isAppearance } from './appearance'
import { markQuitting } from './lifecycle'
import { showNativeNotification } from './notifications'
import { isHere } from './presence'
import { getMainWindow, showMainWindow } from './window'

/** Icons already drawn, by the app's path: the page asks again each time it shows one. */
const appIcons = new Map<string, string>()

export function registerIpcHandlers(): void {
  ipcMain.handle('quit', () => {
    markQuitting()
    app.quit()
  })

  ipcMain.handle('pick-folder', async (_event, title: string) => {
    const window = getMainWindow()
    if (!window) return null
    const result = await dialog.showOpenDialog(window, {
      title,
      properties: ['openDirectory', 'createDirectory'],
    })
    return result.canceled ? null : (result.filePaths[0] ?? null)
  })

  ipcMain.handle('open-external', (_event, url: string) => shell.openExternal(url))

  ipcMain.handle('reveal', (_event, target: string) => shell.showItemInFolder(target))

  // The icon of an app on this computer, for what is part of it. Nothing but an app's is given.
  ipcMain.handle('app-icon', async (_event, target: unknown) => {
    if (process.platform !== 'darwin' || typeof target !== 'string') return null
    if (!isAbsolute(target) || !target.endsWith('.app')) return null
    const drawn = appIcons.get(target)
    if (drawn) return drawn
    try {
      const icon = await nativeImage.createThumbnailFromPath(target, { width: 128, height: 128 })
      if (icon.isEmpty()) return null
      const url = icon.toDataURL()
      appIcons.set(target, url)
      return url
    } catch {
      return null
    }
  })

  ipcMain.handle('focus-window', () => showMainWindow())

  // Whether someone is at the computer, for a renderer starting to follow it (see `presence`).
  ipcMain.handle('presence', () => isHere())

  // The renderer's appearance changed (or it started): the window and the native parts follow, and
  // the next launch opens in it.
  ipcMain.handle('set-appearance', (_event, appearance: unknown) => {
    if (isAppearance(appearance)) applyAppearance(appearance, getMainWindow())
  })

  ipcMain.handle(
    'notify',
    (
      _event,
      payload: {
        title: string
        body: string
        workspace: string | null
        session: string | null
      },
    ) => showNativeNotification(payload.title, payload.body, payload.workspace, payload.session),
  )
}
