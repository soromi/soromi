import {
  type ComponentProps,
  type ReactNode,
  createContext,
  useContext,
  useEffect,
  useState,
} from 'react'

//Components
import { OpenableImage } from '../attachments'

/** Fetches a picture the page cannot fetch itself (see `isGitHubAttachment`): its media type and
 * bytes in base64, or `null` when it cannot be had. */
export type ImageLoader = (url: string) => Promise<{ mediaType: string; data: string } | null>

const ImageLoaderContext = createContext<ImageLoader | null>(null)

/** Gives the markdown under it a way to fetch the pictures the page cannot. */
export function ImageLoaderProvider({
  loader,
  children,
}: {
  loader: ImageLoader
  children: ReactNode
}) {
  return <ImageLoaderContext.Provider value={loader}>{children}</ImageLoaderContext.Provider>
}

/** A picture on GitHub: an attachment (`github.com/user-attachments/…`, a repository's `assets`) or
 * one of its picture hosts. Only a signed-in request gets these, which the page is not. */
export function isGitHubAttachment(src: string): boolean {
  try {
    const url = new URL(src)
    if (url.hostname === 'github.com') {
      return (
        url.pathname.startsWith('/user-attachments/assets/') ||
        /^\/[^/]+\/[^/]+\/assets\//.test(url.pathname)
      )
    }
    return url.hostname.endsWith('.githubusercontent.com')
  } catch {
    return false
  }
}

type Loaded = { mediaType: string; data: string }

const PICTURE =
  'max-h-[420px] max-w-full rounded-lg border border-[var(--soromi-border)] object-contain'

/**
 * The markdown `img`: a GitHub attachment goes through the loader, holding its place meanwhile,
 * and opens at full size when clicked; when it cannot be had, a link to it. Any other picture is
 * shown as it is.
 */
// The markdown's component map types `img` twice (its own props, and a loose index signature), so
// the props here are a union of both; the two fields used are read as unknown and checked.
export function RemoteImage(props: Record<string, unknown> | ComponentProps<'img'>) {
  const { src, alt: altProp } = props as { src?: unknown; alt?: unknown }
  const loader = useContext(ImageLoaderContext)
  const address = typeof src === 'string' ? src : undefined
  const alt = typeof altProp === 'string' ? altProp : undefined
  const remote = address !== undefined && loader !== null && isGitHubAttachment(address)
  const [state, setState] = useState<'loading' | 'failed' | Loaded>('loading')

  useEffect(() => {
    if (!remote || !address || !loader) return
    let live = true
    setState('loading')
    loader(address).then((loaded) => {
      if (live) setState(loaded ?? 'failed')
    })
    return () => {
      live = false
    }
  }, [remote, address, loader])

  if (!address) return null
  const label = alt?.trim() || 'Picture'
  if (!remote) return <img src={address} alt={alt ?? ''} className={`my-2 ${PICTURE}`} />
  if (state === 'loading') {
    return (
      <span
        role="img"
        aria-label={label}
        className="my-2 inline-block h-24 w-40 animate-pulse rounded-lg bg-[var(--soromi-bg-hover)]"
      />
    )
  }
  if (state === 'failed') {
    return (
      <a href={address} target="_blank" rel="noreferrer" className="text-[var(--soromi-accent)]">
        {label} (open on GitHub)
      </a>
    )
  }
  return (
    <span className="my-2 block">
      <OpenableImage
        file={{ mediaType: state.mediaType, data: state.data, filename: alt?.trim() || undefined }}
        alt={label}
        className={PICTURE}
      />
    </span>
  )
}
