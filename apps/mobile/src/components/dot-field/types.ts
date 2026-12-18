import type { DotFieldPreset } from '@soromi/core'
import type { ExpoWebGLRenderingContext } from 'expo-gl'
import type { StyleProp, ViewStyle } from 'react-native'

export type Props = {
  /** `#rrggbb`: a workspace's own colour (data), or one of the theme's. */
  color: string
  /** How it is drawn; a wide field from the top without one. */
  preset?: DotFieldPreset
  /** Whether it moves. Still, it keeps the frame it was on and costs nothing. */
  active?: boolean
  style?: StyleProp<ViewStyle>
}

/** A box's size, in points. */
export type Size = { width: number; height: number }

/** A colour as a shader takes it: each part from 0 to 1. */
export type Rgb = [number, number, number]

/** A field ready to draw: where its picture goes, and where each number of it goes in the shader. */
export type Drawing = {
  gl: ExpoWebGLRenderingContext
  uniforms: Record<Uniform, WebGLUniformLocation | null>
}

export type Uniform =
  | 'uSize'
  | 'uScale'
  | 'uColor'
  | 'uTime'
  | 'uGain'
  | 'uBase'
  | 'uCenter'
  | 'uRadius'
  | 'uSpan'
  | 'uCell'
  | 'uDot'
  | 'uBottom'
  | 'uCentred'

export type DotFieldConfig = {
  /** Frames a second: slow movement, so half of what the screen can do is as smooth to the eye. */
  fps: number
  /** How long it takes to come up, in milliseconds. */
  fadeMs: number
  uniforms: Uniform[]
}
