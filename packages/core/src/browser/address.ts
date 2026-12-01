//Types
import type { BrowserTab } from '@soromi/protocol'

/** A tab with nothing open yet. */
export const BLANK_PAGE = 'about:blank'

/** Whether a host is this computer or one near it, where a server rarely has a certificate. */
function isNearby(host: string): boolean {
  const name = host.toLowerCase()
  if (!name.includes('.') || name.endsWith('.localhost') || name.endsWith('.local')) return true
  const octets = name.split('.').map(Number)
  if (octets.length !== 4 || octets.some((octet) => !Number.isInteger(octet))) return false
  const [first = 0, second = 0] = octets
  return (
    first === 127 ||
    first === 10 ||
    first === 0 ||
    (first === 192 && second === 168) ||
    (first === 172 && second >= 16 && second <= 31)
  )
}

/**
 * What is typed into a Browser tab, as an address it can open: `3000` is `http://localhost:3000`, a
 * machine nearby is plain `http`, anything else `https`. `null` for what is not a web address. The
 * daemon completes what is sent to it the same way (`browser/address.rs`); this is for a view that
 * loads pages itself.
 */
export function completeAddress(typed: string): string | null {
  const text = typed.trim()
  if (text === '' || text === BLANK_PAGE) return BLANK_PAGE
  if (/\s/.test(text)) return null
  const scheme = /^([a-z][a-z0-9+.-]*):\/\//i.exec(text)
  if (scheme) return /^https?$/i.test(scheme[1] ?? '') ? text : null
  // `about:`, `file:` and the like, told from a host with a port by what follows the colon.
  if (!text.startsWith('[') && /^[^:/]+:(?!\d)/.test(text)) return null
  if (/^\d+$/.test(text)) return `http://localhost:${text}`
  if (text.startsWith(':')) return `http://localhost:${text.slice(1)}`
  const authority = text.split(/[/?#]/)[0] ?? ''
  const host = authority.startsWith('[') ? 'localhost' : (authority.split(':')[0] ?? '')
  return `${isNearby(host) ? 'http' : 'https'}://${text}`
}

/** What a Browser tab is called: its page's title, or else its host. */
export function browserTabLabel(tab: Pick<BrowserTab, 'title' | 'url'>): string {
  if (tab.title) return tab.title
  if (tab.url === BLANK_PAGE) return 'New tab'
  try {
    return new URL(tab.url).host || tab.url
  } catch {
    return tab.url
  }
}
