import { useEffect, useState } from 'react'

//Packages
import { completeAddress, useClientStore, useTransport } from '@soromi/client'

/** How often the ports are looked at again while this is on screen: servers start and stop. */
const PORTS_CHECK_MS = 5000

/**
 * What a tab with nothing open offers: an address to type, and whatever is listening on this
 * computer, so a dev server a session just started is one click away.
 */
export function BrowserStart({
  onOpen,
  active = true,
}: {
  onOpen: (url: string) => void
  active?: boolean
}) {
  const transport = useTransport()
  const ports = useClientStore((c) => c.localPorts)
  const [draft, setDraft] = useState('')
  const [wrong, setWrong] = useState(false)

  useEffect(() => {
    if (!active) return
    const ask = () => transport.send({ type: 'list-ports' })
    ask()
    const timer = setInterval(ask, PORTS_CHECK_MS)
    return () => clearInterval(timer)
  }, [active, transport])

  const go = () => {
    const url = completeAddress(draft)
    if (!url || !draft.trim()) {
      setWrong(draft.trim() !== '')
      return
    }
    onOpen(url)
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto px-3 py-3">
      <form
        className="flex flex-col gap-1"
        onSubmit={(event) => {
          event.preventDefault()
          go()
        }}
      >
        <input
          type="text"
          value={draft}
          placeholder="Type a port or an address"
          spellCheck={false}
          autoCapitalize="none"
          onChange={(event) => {
            setDraft(event.target.value)
            setWrong(false)
          }}
          className="h-8 w-full rounded-[8px] border border-[var(--soromi-border)] bg-[var(--soromi-bg-field)] px-2.5 text-[12.5px] text-[var(--soromi-text)] outline-none placeholder:text-[var(--soromi-text-ghost)] focus:border-[var(--soromi-accent)]"
        />
        {wrong && (
          <span className="text-[12px] text-[var(--soromi-danger-soft)]">
            That is not a web address.
          </span>
        )}
      </form>

      <div className="flex flex-col gap-1">
        <span className="px-1 font-semibold text-[11px] text-[var(--soromi-text-faint)] uppercase tracking-[0.04em]">
          On this computer
        </span>
        {ports.length === 0 && (
          <span className="px-1 text-[12.5px] text-[var(--soromi-text-faint)]">
            Nothing is listening right now. Start a dev server and it shows up here.
          </span>
        )}
        {ports.map(({ port, process }) => (
          <button
            key={port}
            type="button"
            onClick={() => onOpen(`http://localhost:${port}`)}
            className="flex cursor-pointer appearance-none items-center justify-between gap-3 rounded-md border-none bg-transparent px-1 py-1.5 text-left hover:bg-[var(--soromi-bg-hover)]"
          >
            <span className="text-[12.5px] text-[var(--soromi-text)]">localhost:{port}</span>
            {process && (
              <span className="truncate text-[12px] text-[var(--soromi-text-faint)]">
                {process}
              </span>
            )}
          </button>
        ))}
      </div>
    </div>
  )
}
