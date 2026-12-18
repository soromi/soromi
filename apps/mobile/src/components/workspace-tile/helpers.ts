/** `#rrggbb` at `percent` opacity, as the platform writes it (`#rrggbbaa`). */
export const withAlpha = (color: string, percent: number): string =>
  `${color}${Math.round((Math.min(100, Math.max(0, percent)) / 100) * 255)
    .toString(16)
    .padStart(2, '0')}`
