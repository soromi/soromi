/**
 * How long the window may be in front with nobody using it before the person counts as away from
 * the app: the daemon then shows banners on this computer again, as it does when the window is
 * behind another. Away from the computer itself (the shell's `presence`), the phone is pushed them
 * too.
 */
export const AWAY_MS = 3 * 60 * 1000

/** How often an unused window is looked at again, to notice it has been left. */
const CHECK_MS = 15_000

/** What counts as someone using the window. */
const INPUT_EVENTS = ['keydown', 'pointerdown', 'pointermove', 'wheel'] as const

/** Whether someone is at the app: its window is in front, and was used within `AWAY_MS`. */
export function isAttended(focused: boolean, lastInput: number, now: number): boolean {
  return focused && now - lastInput < AWAY_MS
}

/** Where the person is, as the daemon is told it. */
export type Attention = {
  /** At the app: its window is in front and in use (`isAttended`). */
  attended: boolean
  /**
   * At the computer, in any app, as the shell says: the daemon then shows its banners here and
   * leaves the phone in a pocket alone. Someone at the app is at the computer, whatever it says.
   */
  here: boolean
}

export function getAttention(attended: boolean, here: boolean): Attention {
  return { attended, here: here || attended }
}

/**
 * Follows where the person is and calls `report` each time that changes, and once to start: at the
 * app (its window in front and in use; coming to the front counts as being used), and at the
 * computer at all (`presence`, the shell's). `resend` reports it again (to a daemon that started
 * over); `stop` ends it.
 */
export function watchAttention(
  report: (attention: Attention) => void,
  presence: (handler: (here: boolean) => void) => () => void,
) {
  let lastInput = Date.now()
  // Nobody is taken to be at the computer until the shell says so.
  let here = false
  let reported: Attention | null = null

  const check = () => {
    const next = getAttention(isAttended(document.hasFocus(), lastInput, Date.now()), here)
    if (reported?.attended === next.attended && reported.here === next.here) return
    reported = next
    report(next)
  }
  const onInput = () => {
    lastInput = Date.now()
    // Back from being away: said at once, not at the next look.
    if (reported?.attended === false) check()
  }
  const onFocus = () => {
    lastInput = Date.now()
    check()
  }

  window.addEventListener('focus', onFocus)
  window.addEventListener('blur', check)
  for (const event of INPUT_EVENTS) window.addEventListener(event, onInput, { passive: true })
  const timer = setInterval(check, CHECK_MS)
  const offPresence = presence((value) => {
    here = value
    check()
  })
  check()

  return {
    resend: () => {
      reported = null
      check()
    },
    stop: () => {
      clearInterval(timer)
      offPresence()
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('blur', check)
      for (const event of INPUT_EVENTS) window.removeEventListener(event, onInput)
    },
  }
}
