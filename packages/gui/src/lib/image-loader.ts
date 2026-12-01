//Types
import type { Transport } from '@soromi/client'
import type { ImageLoader } from '@soromi/ui'

type Loaded = { mediaType: string; data: string } | null

/** Pictures already fetched (or found not to be had), by address, for the window's life. */
const fetched = new Map<string, Loaded>()
/** Who is waiting on an address the daemon has been asked for. */
const waiting = new Map<string, ((loaded: Loaded) => void)[]>()

/**
 * A loader for the markdown's pictures that asks the daemon once per address (`fetch-image`) and
 * hands the answer to everyone who asked for it. The daemon fetches with the GitHub CLI's token,
 * which is how an attachment on a private repository is had at all.
 */
export function imageLoaderFor(transport: Transport): ImageLoader {
  return (url) => {
    const known = fetched.get(url)
    if (known !== undefined) return Promise.resolve(known)
    return new Promise((resolve) => {
      const others = waiting.get(url)
      if (others) {
        others.push(resolve)
        return
      }
      waiting.set(url, [resolve])
      transport.send({ type: 'fetch-image', url })
    })
  }
}

/** The daemon's answer for an address (`image`), to whoever is waiting on it. */
export function imageArrived(url: string, mediaType?: string, data?: string): void {
  const loaded = mediaType && data ? { mediaType, data } : null
  fetched.set(url, loaded)
  for (const resolve of waiting.get(url) ?? []) resolve(loaded)
  waiting.delete(url)
}
