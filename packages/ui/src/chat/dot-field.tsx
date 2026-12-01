import { useEffect, useRef } from 'react'

//Utils
import { cn } from '../lib/utils'

/** Bayer 4×4 thresholds: an ordered dither, so density reads as tone rather than noise. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]

/** How a field is drawn. Every number is a share of the box, so a field scales with it. */
export interface DotFieldOptions {
  /** Any CSS color, or a `var(--token)`, read where the canvas sits. */
  color: string
  /** Where the dots are dense: along the top edge, the bottom edge, or around the middle. */
  anchor?: 'top' | 'bottom' | 'center'
  /** How far from its edge the field reaches before it has faded to nothing (top and bottom). */
  reach?: number
  /** The bright spot's size, as shares of the width and height. */
  rx?: number
  ry?: number
  /** How far the bright spot wanders sideways, and how fast. */
  drift?: number
  speed?: number
  /** A floor of dots across the field, beyond the bright spot. */
  base?: number
  /** Brightness, fixed or by the second since the field appeared: a pulse, a flash. */
  gain?: number | ((t: number) => number)
  /** The grid the dots sit on, and the dots themselves, in CSS pixels. */
  cell?: number
  dot?: number
}

/** A field's settings without its color. */
export type DotFieldPreset = Omit<DotFieldOptions, 'color'>

/** A still, soft blob in the middle of its box: what an empty place shows. */
export const CALM_FIELD: DotFieldPreset = {
  anchor: 'center',
  base: 0,
  rx: 0.5,
  ry: 0.5,
  drift: 0.08,
  speed: 0.4,
  gain: (t) => 0.95 + 0.1 * Math.sin(t * 1.2),
}

/** Rising from the bottom and breathing: an agent at work. */
export const WORKING_FIELD: DotFieldPreset = {
  anchor: 'bottom',
  reach: 0.85,
  rx: 0.6,
  ry: 1.1,
  drift: 0.3,
  speed: 0.35,
  gain: (t) => 1.05 + 0.15 * Math.sin(t * 1.6),
}

/** A wide, slow field from the top: a color shown off. */
export const PREVIEW_FIELD: DotFieldPreset = {
  reach: 0.9,
  rx: 0.75,
  ry: 0.75,
  drift: 0.3,
  speed: 0.3,
}

/** `color` as the canvas can take it: a `var(--token)` read from the element, else as given. */
function resolve(color: string, element: HTMLElement): string {
  const token = /^var\((--[\w-]+)\)$/.exec(color.trim())
  if (!token) return color
  return getComputedStyle(element).getPropertyValue(token[1]).trim() || '#3ecf8e'
}

/**
 * A field of small dots in a color, dense where its `anchor` puts them and fading away from there,
 * with a bright spot that drifts and a gentle wave over the whole: the texture behind a new chat,
 * an agent at work, an empty place. Drawn on a canvas the size of its box, every frame; when the
 * person prefers reduced motion it stands still, drawn once per size and change of settings.
 */
export function DotField({ className, ...options }: DotFieldOptions & { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  // Read every frame, so a change of color or brightness shows without starting the field over.
  const current = useRef(options)
  current.current = options
  const still = useRef(false)

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    still.current = reduce
    const started = performance.now()
    let raf = 0

    const draw = (now: number) => {
      const o = current.current
      const cell = o.cell ?? 5
      const dot = o.dot ?? 2
      const dpr = window.devicePixelRatio || 1
      const w = canvas.clientWidth
      const h = canvas.clientHeight
      if (w === 0 || h === 0) {
        if (!reduce) raf = requestAnimationFrame(draw)
        return
      }
      const pw = Math.round(w * dpr)
      const ph = Math.round(h * dpr)
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw
        canvas.height = ph
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)
      ctx.fillStyle = resolve(o.color, canvas)
      const t = reduce ? 0 : (now - started) / 1000
      const gain = typeof o.gain === 'function' ? o.gain(t) : (o.gain ?? 1)
      const reach = o.reach ?? 0.66
      const fromBottom = o.anchor === 'bottom'
      const centred = o.anchor === 'center'
      const cx = w * (0.5 + (o.drift ?? 0.32) * Math.sin(t * (o.speed ?? 0.18)))
      const cy = centred ? h * 0.5 : h * (0.02 + 0.04 * Math.sin(t * 0.27))
      const base = o.base ?? 0.18
      const rx = w * (o.rx ?? 0.7)
      const ry = h * (o.ry ?? 0.6)
      const span = centred ? h : h * reach
      const cols = Math.ceil(w / cell)
      const rows = Math.ceil(span / cell)
      for (let j = 0; j < rows; j++) {
        const along = j * cell
        const y = fromBottom ? h - cell - along : along
        const fade = centred ? 1 : Math.max(0, 1 - along / span)
        for (let i = 0; i < cols; i++) {
          const x = i * cell
          const dx = (x - cx) / rx
          const dy = (along - cy) / ry
          const glow = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy)) * gain
          if (base === 0 && glow <= 0.02) continue
          const value = glow * 1.15 * fade + base * fade * fade * Math.min(1, gain)
          const wave = 0.08 * Math.sin(x * 0.012 + t * 0.6) * Math.cos(along * 0.02 - t * 0.4)
          const threshold = (BAYER[(j & 3) * 4 + (i & 3)] + 0.5) / 16
          if (value + wave > threshold) {
            ctx.globalAlpha = Math.min(0.85, 0.14 + glow * fade * 0.7)
            ctx.fillRect(x, y, dot, dot)
          }
        }
      }
      ctx.globalAlpha = 1
      if (!reduce) raf = requestAnimationFrame(draw)
    }

    raf = requestAnimationFrame(draw)
    const observer = reduce
      ? new ResizeObserver(() => {
          cancelAnimationFrame(raf)
          raf = requestAnimationFrame(draw)
        })
      : null
    observer?.observe(canvas)
    // Still fields are drawn again when asked to (a change of color).
    redraw.current = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(draw)
    }
    return () => {
      cancelAnimationFrame(raf)
      observer?.disconnect()
      redraw.current = null
    }
  }, [])

  const redraw = useRef<(() => void) | null>(null)
  // biome-ignore lint/correctness/useExhaustiveDependencies: a still field is drawn again when these change; the frame reads them itself.
  useEffect(() => {
    if (still.current) redraw.current?.()
  }, [options.color, options.gain, options.anchor])

  return <canvas ref={ref} className={cn('pointer-events-none block h-full w-full', className)} />
}
