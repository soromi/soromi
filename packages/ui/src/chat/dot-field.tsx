import { DOT_FIELD_BAYER, dotFieldAt } from '@soromi/core'
import { useEffect, useRef } from 'react'

//Utils
import { cn } from '../lib/utils'

//Types
import type { DotFieldPreset } from '@soromi/core'

/** How a field is drawn, and in what color. */
export interface DotFieldOptions extends DotFieldPreset {
  /** Any CSS color, or a `var(--token)`, read where the canvas sits. */
  color: string
}

/** `color` as the canvas can take it: a `var(--token)` read from the element, else as given. */
function resolve(color: string, element: HTMLElement): string {
  const token = /^var\((--[\w-]+)\)$/.exec(color.trim())
  if (!token) return color
  return getComputedStyle(element).getPropertyValue(token[1]).trim() || '#3ecf8e'
}

/** The gap between frames. The field moves slowly, so a few frames a second read as smooth. */
const FRAME_MS = 1000 / 15

/**
 * A field of small dots in a color, dense where its `anchor` puts them and fading away from there,
 * with a bright spot that drifts and a gentle wave over the whole: the texture behind a new chat,
 * an agent at work, an empty place. Drawn on a canvas the size of its box, a few times a second
 * while the window is in front and showing; when the person prefers reduced motion it stands still,
 * drawn once per size and change of settings.
 */
export function DotField({ className, ...options }: DotFieldOptions & { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  // Read every frame, so a change of brightness shows without starting the field over.
  const current = useRef(options)
  current.current = options
  // Draws the field again with its color read afresh: a change of color, or of appearance.
  const recolor = useRef<(() => void) | null>(null)

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    const started = performance.now()
    let raf = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    // The box's size, as the observer last reported it: never measured while drawing.
    let w = 0
    let h = 0
    let fill: string | null = null

    const paint = (now: number) => {
      const o = current.current
      const dpr = window.devicePixelRatio || 1
      const pw = Math.round(w * dpr)
      const ph = Math.round(h * dpr)
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw
        canvas.height = ph
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)
      fill ??= resolve(o.color, canvas)
      ctx.fillStyle = fill
      const t = reduce ? 0 : (now - started) / 1000
      const { gain, base, cx, cy, rx, ry, span, cell, dot, fromBottom, centred } = dotFieldAt(
        o,
        w,
        h,
        t,
      )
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
          const threshold = (DOT_FIELD_BAYER[(j & 3) * 4 + (i & 3)] + 0.5) / 16
          if (value + wave > threshold) {
            ctx.globalAlpha = Math.min(0.85, 0.14 + glow * fade * 0.7)
            ctx.fillRect(x, y, dot, dot)
          }
        }
      }
      ctx.globalAlpha = 1
    }

    // Nothing is drawn, and nothing scheduled, for a box with no size or a window nobody is
    // looking at; the observer and the listeners below start it again.
    const showing = () => w > 0 && h > 0 && !document.hidden && document.hasFocus()
    const stop = () => {
      cancelAnimationFrame(raf)
      clearTimeout(timer)
      raf = 0
      timer = undefined
    }
    const frame = (now: number) => {
      raf = 0
      if (w === 0 || h === 0) return
      paint(now)
      if (!reduce && showing()) timer = setTimeout(schedule, FRAME_MS)
    }
    const schedule = () => {
      timer = undefined
      if (raf === 0) raf = requestAnimationFrame(frame)
    }
    // One frame now, and the ones after it if the field is moving and showing.
    const restart = () => {
      stop()
      if (w > 0 && h > 0) schedule()
    }

    const observer = new ResizeObserver((entries) => {
      const box = entries[entries.length - 1]?.contentRect
      if (!box) return
      w = box.width
      h = box.height
      restart()
    })
    observer.observe(canvas)

    const onVisibility = () => {
      if (reduce) return
      if (showing()) restart()
      else stop()
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('focus', onVisibility)
    window.addEventListener('blur', onVisibility)

    recolor.current = () => {
      fill = null
      restart()
    }
    // The app's appearance changed: a color given as a token now names another one.
    const appearance = new MutationObserver(() => recolor.current?.())
    appearance.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })

    return () => {
      stop()
      observer.disconnect()
      appearance.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('focus', onVisibility)
      window.removeEventListener('blur', onVisibility)
      recolor.current = null
    }
  }, [])

  // biome-ignore lint/correctness/useExhaustiveDependencies: the color is read again, and a still field drawn again, when these change; the frame reads the rest itself.
  useEffect(() => {
    recolor.current?.()
  }, [options.color, options.gain, options.anchor])

  return <canvas ref={ref} className={cn('pointer-events-none block h-full w-full', className)} />
}
