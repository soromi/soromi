/** How the tile is made: the mark's share of it, by whether the mark brings its own colours. */
export const INTEGRATION_TILE = {
  mark: 0.53,
  own: 0.76,
  radius: 0.27,
  letters: 0.37,
  /** The marks that come in their own colours, so fill more of a neutral tile. */
  ownColors: ['context7', 'playwright'],
  /** The brands whose mark goes by another name. */
  marks: { database: 'postgresql', 'mobile-mcp': 'mobilenext' } as Record<string, string>,
}
