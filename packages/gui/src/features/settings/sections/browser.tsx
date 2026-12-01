import { useEffect } from 'react'

//Packages
import { useClientStore, useTransport } from '@soromi/client'
import { Switch, cn } from '@soromi/ui'

//Components
import { SETTINGS_BUTTON, SettingsGroup, SettingsPage, SettingsRow } from '../layout'

/**
 * The Browser tab: pages a session opens run on this computer, in a Chromium-based browser
 * installed here, so `localhost` and the rest of what this computer reaches load as they would
 * here, in the app and from a paired phone. Says which browsers are installed (looked for again
 * every time this opens), which one is used, and turns the tab on, which needs one of them.
 */
export function BrowserSection() {
  const transport = useTransport()
  const browser = useClientStore((s) => s.browser)
  const installed = browser?.installed ?? []
  const none = browser !== null && installed.length === 0

  const check = () => transport.send({ type: 'get-browser' })
  useEffect(() => {
    transport.send({ type: 'get-browser' })
  }, [transport])

  const set = (enabled: boolean, path?: string) =>
    transport.send({ type: 'set-browser', enabled, path })

  return (
    <SettingsPage
      title="Browser"
      description="Open your dev servers and other pages in a Browser tab. They run on this computer, so localhost works, here and from your phone."
      action={
        <button type="button" className={SETTINGS_BUTTON} onClick={check}>
          Check again
        </button>
      }
    >
      <SettingsGroup
        label="Engine"
        hint="The Browser tab needs a Chromium-based browser: Google Chrome, Microsoft Edge, Brave, Chromium or Vivaldi. It uses a profile of its own, so you sign in to sites there separately."
      >
        {browser === null && (
          <div className="px-4 py-6 text-center text-[12.5px] text-[var(--soromi-text-faint)]">
            Looking for a browser…
          </div>
        )}
        {none && (
          <div className="flex flex-col gap-1 px-4 py-4">
            <span className="font-medium text-[13px] text-[var(--soromi-amber-text)]">
              No Chromium-based browser found
            </span>
            <span className="text-[12.5px] text-[var(--soromi-text-faint)] leading-[1.5]">
              Install Google Chrome, Microsoft Edge, Brave or Chromium on this computer, then check
              again.
            </span>
          </div>
        )}
        {installed.map((install) => {
          const used = install.path === browser?.path
          return (
            <SettingsRow
              key={install.path}
              title={
                <span className="flex items-center gap-2">
                  {install.name}
                  {install.version && (
                    <span className="font-normal text-[12px] text-[var(--soromi-text-faint)]">
                      {install.version}
                    </span>
                  )}
                </span>
              }
              description={
                <span className="[font-family:var(--soromi-font-mono)]">{install.path}</span>
              }
              control={
                used ? (
                  <span className="text-[12px] text-[var(--soromi-accent)]">In use</span>
                ) : (
                  <button
                    type="button"
                    className={SETTINGS_BUTTON}
                    onClick={() => set(browser?.enabled ?? false, install.path)}
                  >
                    Use this
                  </button>
                )
              }
            />
          )
        })}
      </SettingsGroup>

      <SettingsGroup>
        <SettingsRow
          title="Browser tab"
          description={
            none
              ? 'Needs a Chromium-based browser on this computer.'
              : 'Show a Browser tab in sessions, on this computer and on your paired phones.'
          }
          control={
            <span className={cn(none && 'opacity-50')}>
              <Switch
                checked={browser?.enabled ?? false}
                disabled={browser === null || none}
                onCheckedChange={(enabled) => set(enabled)}
                aria-label="Browser tab"
              />
            </span>
          }
        />
      </SettingsGroup>
    </SettingsPage>
  )
}
