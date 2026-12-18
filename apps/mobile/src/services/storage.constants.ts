/** The files the app keeps things in. */
export const STORAGE = {
  seen: 'seen.json',
  /** How long what was seen waits before it is written, so a burst of it is written once. */
  saveMs: 800,
} as const
