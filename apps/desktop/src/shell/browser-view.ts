// The Browser tab's pages are shown in `<webview>`s in the renderer: real pages from anywhere, so
// each is kept from reaching anything of the app's. A page runs in a storage of its own, asks for
// nothing (camera, location, notifications), stays on the web, and a link that would open a new
// window opens in its own tab instead, since the app opens no windows for the web.

import { app, type WebContents } from 'electron'

const isWeb = (url: string): boolean => /^https?:/i.test(url) || url === 'about:blank'

function guard(page: WebContents): void {
  page.session.setPermissionRequestHandler((_page, _permission, answer) => answer(false))
  page.session.setPermissionCheckHandler(() => false)
  page.setWindowOpenHandler(({ url }) => {
    if (isWeb(url)) void page.loadURL(url)
    return { action: 'deny' }
  })
  page.on('will-navigate', (event) => {
    if (!isWeb(event.url)) event.preventDefault()
  })
}

/** Holds every `<webview>` to the above, whatever the renderer asks of it. */
export function guardBrowserViews(): void {
  app.on('web-contents-created', (_event, contents) => {
    if (contents.getType() === 'webview') guard(contents)
    contents.on('will-attach-webview', (event, preferences, params) => {
      delete preferences.preload
      preferences.nodeIntegration = false
      preferences.nodeIntegrationInSubFrames = false
      preferences.contextIsolation = true
      preferences.sandbox = true
      preferences.webSecurity = true
      if (!isWeb(params.src)) event.preventDefault()
    })
  })
}
