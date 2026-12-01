// Whether someone is at this computer at all, in any app: it had input in the last few minutes, and
// its screen is neither locked nor asleep. The renderer passes it on to the daemon, which then shows
// a banner on this screen and leaves a phone in a pocket alone; with nobody here, the phone is
// pushed it too.

import { type BrowserWindow, powerMonitor } from 'electron'

/** How long the computer may go without input, in any app, before the person counts as away. */
const AWAY_SECONDS = 3 * 60
/** How often the idle time is looked at again, to notice the person has left or come back. */
const CHECK_MS = 10_000

/** What the system says by events rather than by its idle state. */
const state = { locked: false, asleep: false, switchedOut: false }
let reported: boolean | null = null

/**
 * Whether someone is at the computer now. A system that cannot tell (`unknown`) has nobody here,
 * so the phone is pushed as it was before the computer could say.
 */
export function isHere(): boolean {
  if (state.locked || state.asleep || state.switchedOut) return false
  return powerMonitor.getSystemIdleState(AWAY_SECONDS) === 'active'
}

/**
 * Follows the person coming and going, and tells the window each time that changes (it asks for
 * the value itself when it starts). Call once, after the app is ready.
 */
export function watchPresence(getWindow: () => BrowserWindow | null): void {
  const check = () => {
    const here = isHere()
    if (here === reported) return
    reported = here
    getWindow()?.webContents.send('presence', here)
  }
  const set = (change: Partial<typeof state>) => () => {
    Object.assign(state, change)
    check()
  }

  powerMonitor.on('lock-screen', set({ locked: true }))
  powerMonitor.on('unlock-screen', set({ locked: false }))
  powerMonitor.on('suspend', set({ asleep: true }))
  powerMonitor.on('resume', set({ asleep: false }))
  // macOS: another user's session took the screen, or this one came back.
  powerMonitor.on('user-did-resign-active', set({ switchedOut: true }))
  powerMonitor.on('user-did-become-active', set({ switchedOut: false }))
  setInterval(check, CHECK_MS)
}
