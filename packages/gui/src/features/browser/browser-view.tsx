import { createElement, useCallback, useEffect, useRef, useState } from 'react'

//Packages
import { BLANK_PAGE, completeAddress, useTransport } from '@soromi/client'
import { cn } from '@soromi/ui'

//Components
import { BrowserStart } from './browser-start'

//Constants
import { isElectron } from '@/config'

//Types
import type { BrowserTab } from '@soromi/protocol'

/** Electron's `<webview>`, as far as this uses it. */
interface WebView extends HTMLElement {
  loadURL: (url: string) => Promise<void>
  goBack: () => void
  goForward: () => void
  reload: () => void
  stop: () => void
  canGoBack: () => boolean
  canGoForward: () => boolean
}

/** A navigation given up on, which is the page moving on rather than anything going wrong. */
const ABORTED = -3

/**
 * One Browser tab's page, in a real view of this window's: a `<webview>` under the desktop app,
 * with a storage of its own (`browser-view.ts` in the shell holds it to what it may do). It starts at
 * the tab's address, and tells the daemon where it goes, for the list every viewport shows; where it
 * goes after that is its own. Outside the desktop app, a plain frame stands in, for the gui's dev
 * server, without history.
 */
export function BrowserView({ tab, visible }: { tab: BrowserTab; visible: boolean }) {
  const transport = useTransport()
  // The address it first opened: changing a webview's `src` would navigate it again.
  const [source, setSource] = useState(tab.url === BLANK_PAGE ? null : tab.url)
  const [address, setAddress] = useState(source ?? '')
  const [editing, setEditing] = useState(false)
  const [wrong, setWrong] = useState(false)
  const [loading, setLoading] = useState(false)
  const [moves, setMoves] = useState({ back: false, forward: false })
  const [failure, setFailure] = useState<string | null>(null)
  const view = useRef<WebView | null>(null)
  const place = useRef({ url: source ?? '', title: '' })
  const tabId = tab.id

  const report = useCallback(() => {
    const { url, title } = place.current
    transport.send({ type: 'browser-report', tab: tabId, url, title })
  }, [transport, tabId])

  // A ref callback would run on every render: the listeners go on once, when the view appears.
  const attach = useCallback(
    (element: HTMLElement | null) => {
      if (!isElectron || !element || element === view.current) return
      const webview = element as WebView
      view.current = webview
      const refresh = () => setMoves({ back: webview.canGoBack(), forward: webview.canGoForward() })
      const arrived = (url: string) => {
        place.current.url = url
        setAddress(url)
        setFailure(null)
        refresh()
        report()
      }
      type Moved = Event & { url: string; isMainFrame?: boolean }
      webview.addEventListener('did-start-loading', () => setLoading(true))
      webview.addEventListener('did-stop-loading', () => {
        setLoading(false)
        refresh()
      })
      webview.addEventListener('did-navigate', (event) => arrived((event as Moved).url))
      webview.addEventListener('did-navigate-in-page', (event) => {
        const moved = event as Moved
        if (moved.isMainFrame !== false) arrived(moved.url)
      })
      webview.addEventListener('page-title-updated', (event) => {
        place.current.title = (event as Event & { title: string }).title
        report()
      })
      webview.addEventListener('did-fail-load', (event) => {
        const failed = event as Event & {
          errorCode: number
          errorDescription: string
          validatedURL: string
          isMainFrame: boolean
        }
        if (failed.isMainFrame && failed.errorCode !== ABORTED) {
          setAddress(failed.validatedURL)
          setFailure(`Couldn't reach ${failed.validatedURL} (${failed.errorDescription}).`)
        }
      })
    },
    [report],
  )

  useEffect(() => {
    if (source && !isElectron) {
      place.current.url = source
      report()
    }
  }, [source, report])

  const go = (url: string) => {
    setFailure(null)
    setAddress(url)
    place.current = { url, title: '' }
    if (view.current) void view.current.loadURL(url).catch(() => {})
    else setSource(url)
    // A view not yet there reports when it arrives; it is on its way, so the list says so now.
    report()
  }

  const submit = () => {
    const url = completeAddress(address)
    if (!url || url === BLANK_PAGE) {
      setWrong(url === null)
      return
    }
    setWrong(false)
    setEditing(false)
    go(url)
  }

  return (
    <div
      className={cn(
        'absolute inset-0 flex min-h-0 flex-col',
        !visible && 'pointer-events-none invisible',
      )}
    >
      {source && (
        <form
          className="flex flex-none items-center gap-0.5 px-1.5 pb-1.5"
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          <ToolButton
            label="Back"
            disabled={!moves.back}
            onClick={() => view.current?.goBack()}
            path="M15 6l-6 6 6 6"
          />
          <ToolButton
            label="Forward"
            disabled={!moves.forward}
            onClick={() => view.current?.goForward()}
            path="M9 6l6 6-6 6"
          />
          <ToolButton
            label={loading ? 'Stop' : 'Reload'}
            onClick={() => (loading ? view.current?.stop() : view.current?.reload())}
            path={loading ? 'M6 6l12 12M18 6L6 18' : 'M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5'}
          />
          <input
            type="text"
            value={address}
            spellCheck={false}
            autoCapitalize="none"
            aria-label="Address"
            aria-invalid={wrong}
            onFocus={(event) => {
              setEditing(true)
              event.target.select()
            }}
            onBlur={() => setEditing(false)}
            onChange={(event) => {
              setAddress(event.target.value)
              setWrong(false)
            }}
            className={cn(
              'ml-1 h-[26px] min-w-0 flex-1 rounded-[7px] border border-[var(--soromi-border)] bg-[var(--soromi-bg-field)] px-2 text-[12px] text-[var(--soromi-text)] outline-none focus:border-[var(--soromi-accent)]',
              !editing && 'text-[var(--soromi-text-dim)]',
              wrong &&
                'border-[var(--soromi-danger-soft)] focus:border-[var(--soromi-danger-soft)]',
            )}
          />
        </form>
      )}

      {!source && <BrowserStart onOpen={go} active={visible} />}

      {source && (
        <div className="relative min-h-0 flex-1 border-[var(--soromi-border-subtle)] border-t bg-white">
          {isElectron ? (
            createElement('webview', {
              ref: attach,
              src: source,
              // Its own storage, kept between launches, apart from the app's.
              partition: 'persist:soromi-browser',
              className: 'absolute inset-0 h-full w-full',
            })
          ) : (
            <iframe
              key={source}
              title={tab.title || tab.url}
              src={source}
              className="absolute inset-0 h-full w-full border-none"
            />
          )}
          {failure && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[var(--soromi-bg-terminal)] px-6 text-center">
              <span className="text-[13px] text-[var(--soromi-text-dim)]">{failure}</span>
              <button
                type="button"
                onClick={() => {
                  setFailure(null)
                  view.current?.reload()
                }}
                className="cursor-pointer appearance-none rounded-lg border border-[var(--soromi-border)] bg-transparent px-3 py-1.5 font-medium text-[12.5px] text-[var(--soromi-text-dim)] hover:bg-[var(--soromi-bg-hover)]"
              >
                Try again
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function ToolButton({
  label,
  path,
  disabled = false,
  onClick,
}: {
  label: string
  path: string
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="flex h-[26px] w-[26px] flex-none cursor-pointer appearance-none items-center justify-center rounded-[7px] border-none bg-transparent text-[var(--soromi-text-faint)] hover:bg-[var(--soromi-bg-hover)] hover:text-[var(--soromi-text-dim)] disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent"
    >
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d={path} />
      </svg>
    </button>
  )
}
