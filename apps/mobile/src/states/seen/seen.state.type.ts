import type { SeenSessions } from '@soromi/core'
import type { SessionSummary } from '@soromi/protocol'

export type SeenActions = {
  /** What was kept from the last time the app ran. */
  load: (at: SeenSessions) => void
  /** The sessions there are: one met for the first time counts as seen now. */
  meet: (sessions: SeenSession[]) => void
  /** Sessions were in front of the person. */
  mark: (sessions: SeenSession[]) => void
  /** Moving to another computer clears what came from this one. This did not. */
  reset: () => void
}

/** What of a session says when it was last news. */
export type SeenSession = Pick<SessionSummary, 'id' | 'updated'>

export type SeenType = {
  sessions: {
    /** When this phone last had each session in view, by id, in Unix seconds. */
    at: SeenSessions
  }
  /** Grouped so the object stays reference-stable: `useSeenActions` needs no shallow compare. */
  actions: SeenActions
}
