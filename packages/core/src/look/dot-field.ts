/** How a field of dots is drawn. Every number is a share of the box, so a field scales with it. */
export interface DotFieldPreset {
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
  /** The grid the dots sit on, and the dots themselves, in CSS pixels or points. */
  cell?: number
  dot?: number
}

/** Bayer 4×4 thresholds: an ordered dither, so density reads as tone rather than noise. */
export const DOT_FIELD_BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5] as const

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

/** A field at a moment, worked out for a box: what is the same for all its dots. */
export interface DotFieldFrame {
  t: number
  gain: number
  base: number
  /** The bright spot, and how far it reaches each way. */
  cx: number
  cy: number
  rx: number
  ry: number
  /** How far from its edge the field goes; the whole box for one in the middle. */
  span: number
  cell: number
  dot: number
  fromBottom: boolean
  centred: boolean
}

/** A field's numbers in a box `w` by `h`, `t` seconds after it appeared. */
export function dotFieldAt(o: DotFieldPreset, w: number, h: number, t: number): DotFieldFrame {
  const centred = o.anchor === 'center'
  return {
    t,
    gain: typeof o.gain === 'function' ? o.gain(t) : (o.gain ?? 1),
    base: o.base ?? 0.18,
    cx: w * (0.5 + (o.drift ?? 0.32) * Math.sin(t * (o.speed ?? 0.18))),
    cy: centred ? h * 0.5 : h * (0.02 + 0.04 * Math.sin(t * 0.27)),
    rx: w * (o.rx ?? 0.7),
    ry: h * (o.ry ?? 0.6),
    span: centred ? h : h * (o.reach ?? 0.66),
    cell: o.cell ?? 5,
    dot: o.dot ?? 2,
    fromBottom: o.anchor === 'bottom',
    centred,
  }
}
