//Constants
import { DOT_FIELD, FRAGMENT, QUAD, VERTEX } from './constants'

//Type
import type { DotFieldFrame } from '@soromi/core'
import type { ExpoWebGLRenderingContext } from 'expo-gl'
import type { Drawing, Rgb, Size, Uniform } from './types'

/** `#rrggbb` as a shader takes it. Anything else is white, so it shows rather than fails. */
export const toRgb = (color: string): Rgb => {
  const hex = /^#([0-9a-f]{6})$/i.exec(color)?.[1]
  if (!hex) return [1, 1, 1]
  const part = (at: number) => Number.parseInt(hex.slice(at, at + 2), 16) / 255

  return [part(0), part(2), part(4)]
}

/** Whether enough time has passed since the last frame to draw the next one, both in ms. */
export const isDue = (now: number, last: number): boolean => now - last >= 1000 / DOT_FIELD.fps - 2

/** The shader on the graphics processor, with its numbers found; `null` where it cannot be made. */
export const makeDrawing = (gl: ExpoWebGLRenderingContext): Drawing | null => {
  const program = gl.createProgram()
  const compile = (type: number, source: string) => {
    const shader = gl.createShader(type)
    if (!shader) return false
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return false
    gl.attachShader(program, shader)

    return true
  }
  if (!program) return null
  if (!compile(gl.VERTEX_SHADER, VERTEX) || !compile(gl.FRAGMENT_SHADER, FRAGMENT)) return null
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null
  // biome-ignore lint/correctness/useHookAtTopLevel: the graphics library's own name, not a hook.
  gl.useProgram(program)

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(QUAD), gl.STATIC_DRAW)
  const at = gl.getAttribLocation(program, 'aAt')
  gl.enableVertexAttribArray(at)
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0)

  const uniforms = Object.fromEntries(
    DOT_FIELD.uniforms.map((name) => [name, gl.getUniformLocation(program, name)]),
  ) as Record<Uniform, WebGLUniformLocation | null>

  return { gl, uniforms }
}

/** One frame of the field, in a box of `size` points. */
export const drawField = (
  { gl, uniforms }: Drawing,
  size: Size,
  color: Rgb,
  frame: DotFieldFrame,
): void => {
  gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight)
  gl.clearColor(0, 0, 0, 0)
  gl.clear(gl.COLOR_BUFFER_BIT)
  gl.uniform2f(uniforms.uSize, size.width, size.height)
  gl.uniform1f(uniforms.uScale, gl.drawingBufferWidth / size.width)
  gl.uniform3f(uniforms.uColor, color[0], color[1], color[2])
  gl.uniform1f(uniforms.uTime, frame.t)
  gl.uniform1f(uniforms.uGain, frame.gain)
  gl.uniform1f(uniforms.uBase, frame.base)
  gl.uniform2f(uniforms.uCenter, frame.cx, frame.cy)
  gl.uniform2f(uniforms.uRadius, frame.rx, frame.ry)
  gl.uniform1f(uniforms.uSpan, frame.span)
  gl.uniform1f(uniforms.uCell, frame.cell)
  gl.uniform1f(uniforms.uDot, frame.dot)
  gl.uniform1f(uniforms.uBottom, frame.fromBottom ? 1 : 0)
  gl.uniform1f(uniforms.uCentred, frame.centred ? 1 : 0)
  gl.drawArrays(gl.TRIANGLES, 0, QUAD.length / 2)
  gl.endFrameEXP()
}
