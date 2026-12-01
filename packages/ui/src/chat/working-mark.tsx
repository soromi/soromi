/** The spark's path around the ring: each pixel's start, as a share of the cycle, clockwise from
 * the top left; the middle pixel takes no part. */
const PHASE = [0, 0.125, 0.25, 0.875, null, 0.375, 0.75, 0.625, 0.5] as const
const CYCLE_S = 0.96

/**
 * The chat's live "working" mark: a 3×3 grid of amber pixels with a spark running around the
 * outer ring, the way a small machine shows it is busy. CSS only (see `.soromi-pix` in the theme):
 * every pixel fades the same way, each offset in time; the middle one just sits there, dimly.
 */
export function WorkingMark({ size = 12 }: { size?: number }) {
  const pixel = (size - 3) / 3
  const gap = 1.5 * (size / 12)
  return (
    <span
      aria-hidden="true"
      className="inline-grid flex-none"
      style={{
        gridTemplateColumns: `repeat(3, ${pixel}px)`,
        gridTemplateRows: `repeat(3, ${pixel}px)`,
        gap,
      }}
    >
      {PHASE.map((phase, index) =>
        phase === null ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: a fixed grid; the index is the pixel.
          <i key={index} className="block bg-[var(--soromi-amber)] opacity-[0.35]" />
        ) : (
          <i
            // biome-ignore lint/suspicious/noArrayIndexKey: a fixed grid; the index is the pixel.
            key={index}
            className="soromi-pix block bg-[var(--soromi-amber)]"
            style={{ animationDelay: `${-phase * CYCLE_S}s` }}
          />
        ),
      )}
    </span>
  )
}
