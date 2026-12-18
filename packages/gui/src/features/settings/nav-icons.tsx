// biome-ignore-all lint/a11y/noSvgWithoutTitle: decorative glyphs — aria-hidden is set via the shared `iconProps` spread, which biome can't see through.
// Small stroked glyphs for the Settings left-nav and the appearance toggle (inline so there are no
// icon assets to hunt for). 18px by default; the sun/moon override to 16px.

const iconProps = {
  width: 18,
  height: 18,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.7,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
}

export const NavAccountsIcon = () => (
  <svg {...iconProps}>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 20c0-4 3.6-6 8-6s8 2 8 6" />
  </svg>
)

export const NavAppearanceIcon = () => (
  <svg {...iconProps}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 3v18" />
  </svg>
)

export const NavNotificationsIcon = () => (
  <svg {...iconProps}>
    <path d="M6 9a6 6 0 0 1 12 0c0 5 2 6 2 6H4s2-1 2-6" />
    <path d="M10.5 20a1.8 1.8 0 0 0 3 0" />
  </svg>
)

export const NavModelsIcon = () => (
  <svg {...iconProps}>
    <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" />
    <path d="M4 7.5l8 4.5 8-4.5M12 12v9" />
  </svg>
)

export const NavBrowserIcon = () => (
  <svg {...iconProps}>
    <rect x="3" y="4" width="18" height="16" rx="2.5" />
    <path d="M3 9h18M6.5 6.5h.01M9 6.5h.01" />
  </svg>
)

export const NavRemoteIcon = () => (
  <svg {...iconProps}>
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
  </svg>
)

export const NavAboutIcon = () => (
  <svg {...iconProps}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5M12 8h.01" />
  </svg>
)

export const NavReviewIcon = () => (
  <svg {...iconProps}>
    <circle cx="6" cy="6" r="2.5" />
    <circle cx="18" cy="18" r="2.5" />
    <path d="M13 6h3a2 2 0 0 1 2 2v7.5" />
    <path d="M15.5 3.5L13 6l2.5 2.5" />
    <path d="M11 18H8a2 2 0 0 1-2-2V8.5" />
    <path d="M8.5 20.5L11 18l-2.5-2.5" />
  </svg>
)

export const NavIntegrationsIcon = () => (
  <svg {...iconProps}>
    <path d="M9 3v4M15 3v4" />
    <path d="M6 7h12v3.5a6 6 0 0 1-12 0z" />
    <path d="M12 16.5V21" />
  </svg>
)
