/** Small feather-style icons for the settings nav. Stroke follows the surrounding text color. */

const props = {
  width: 16,
  height: 16,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.7,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
}

export function FolderIcon() {
  return (
    <svg {...props} aria-hidden="true">
      <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
    </svg>
  )
}

export function UsersIcon() {
  return (
    <svg {...props} aria-hidden="true">
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  )
}

export function InstructionsIcon() {
  return (
    <svg {...props} aria-hidden="true">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6M16 13H8M16 17H8M10 9H8" />
    </svg>
  )
}

export function WarningIcon() {
  return (
    <svg {...props} aria-hidden="true">
      <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
      <path d="M12 9v4M12 17h.01" />
    </svg>
  )
}

export function PaletteIcon() {
  return (
    <svg {...props} aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <circle cx="8.5" cy="10" r="1.2" />
      <circle cx="12.5" cy="7.5" r="1.2" />
      <circle cx="16" cy="10.5" r="1.2" />
      <path d="M12 21a3 3 0 0 1-3-3 2 2 0 0 1 2-2h2a3 3 0 0 0 3-3" />
    </svg>
  )
}
