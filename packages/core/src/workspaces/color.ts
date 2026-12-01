/** The colors a workspace can be given, as the settings screen offers them. */
export const WORKSPACE_COLORS: readonly { hex: string; label: string }[] = [
  { hex: '#3ecf8e', label: 'Green' },
  { hex: '#4fd1d9', label: 'Teal' },
  { hex: '#6b93d6', label: 'Blue' },
  { hex: '#a78bfa', label: 'Violet' },
  { hex: '#e08585', label: 'Rose' },
  { hex: '#d97757', label: 'Orange' },
  { hex: '#e0b341', label: 'Amber' },
  { hex: '#9a9a9e', label: 'Grey' },
]

const HEX = /^#[0-9a-f]{6}$/i

/** Whether `value` is a color as the daemon keeps one: `#rrggbb`. */
export function isWorkspaceColor(value: string | null | undefined): value is string {
  return typeof value === 'string' && HEX.test(value)
}

/**
 * The color a workspace shows: the one chosen for it, or else one of the presets picked from its
 * name, the same every time, so workspaces tell apart before anyone chooses. Grey is left to
 * choosing.
 */
export function workspaceColor(name: string, chosen?: string | null): string {
  if (isWorkspaceColor(chosen)) return chosen.toLowerCase()
  const palette = WORKSPACE_COLORS.slice(0, -1)
  let hash = 0
  for (const char of name) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0

  return palette[hash % palette.length].hex
}

/** `color` at `percent` opacity over whatever is behind it, as CSS. */
export function tint(color: string, percent: number): string {
  return `color-mix(in srgb, ${color} ${percent}%, transparent)`
}
