import { DOT_FIELD_BAYER } from '@soromi/core'

//Type
import type { DotFieldConfig } from './types'

export const DOT_FIELD: DotFieldConfig = {
  fps: 30,
  fadeMs: 400,
  uniforms: [
    'uSize',
    'uScale',
    'uColor',
    'uTime',
    'uGain',
    'uBase',
    'uCenter',
    'uRadius',
    'uSpan',
    'uCell',
    'uDot',
    'uBottom',
    'uCentred',
  ],
}

/** Two triangles over the whole view. */
export const QUAD = [-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]

export const VERTEX = `
attribute vec2 aAt;
void main() { gl_Position = vec4(aAt, 0.0, 1.0); }
`

const THRESHOLDS = DOT_FIELD_BAYER.map(
  (value, index) => `if (i == ${index}) return ${((value + 0.5) / 16).toFixed(5)};`,
).join('\n  ')

/**
 * The desktop's field of dots, a pixel at a time: which cell the pixel is in, whether it is on that
 * cell's dot, and whether the field is dense enough there for the dot to be drawn.
 */
export const FRAGMENT = `
precision highp float;
uniform vec2 uSize;
uniform float uScale;
uniform vec3 uColor;
uniform float uTime;
uniform float uGain;
uniform float uBase;
uniform vec2 uCenter;
uniform vec2 uRadius;
uniform float uSpan;
uniform float uCell;
uniform float uDot;
uniform float uBottom;
uniform float uCentred;

float threshold(int i) {
  ${THRESHOLDS}
  return 1.0;
}

void main() {
  vec2 at = gl_FragCoord.xy / uScale;
  float down = uSize.y - at.y;
  // How far from the edge the field starts at, where the dot is in its cell.
  float depth = uBottom > 0.5 ? at.y : down;
  vec2 cell = floor(vec2(at.x, depth) / uCell);
  vec2 inside = vec2(at.x, depth) - cell * uCell;
  if (uBottom > 0.5) inside.y = uCell - inside.y;
  if (inside.x >= uDot || inside.y >= uDot || inside.y < 0.0) discard;
  vec2 p = cell * uCell;
  if (p.y >= uSpan) discard;

  float fade = uCentred > 0.5 ? 1.0 : max(0.0, 1.0 - p.y / uSpan);
  float glow = max(0.0, 1.0 - length((p - uCenter) / uRadius)) * uGain;
  if (uBase <= 0.0 && glow <= 0.02) discard;
  float value = glow * 1.15 * fade + uBase * fade * fade * min(1.0, uGain);
  float wave = 0.08 * sin(p.x * 0.012 + uTime * 0.6) * cos(p.y * 0.02 - uTime * 0.4);
  int index = int(mod(cell.y, 4.0)) * 4 + int(mod(cell.x, 4.0));
  if (value + wave <= threshold(index)) discard;

  float alpha = min(0.85, 0.14 + glow * fade * 0.7);
  gl_FragColor = vec4(uColor * alpha, alpha);
}
`
