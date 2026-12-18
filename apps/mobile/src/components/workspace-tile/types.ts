export type Props = {
  name: string
  /** `#rrggbb`: the workspace's own colour, which is data and not the theme's. */
  color: string
  /** Every workspace's name, which decides how many letters tell this one apart. */
  names: string[]
  /** Width and height, in points. */
  size?: number
  /** Something in it is at work: a dot at its corner says so. */
  running?: boolean
}
