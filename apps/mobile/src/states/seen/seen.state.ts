//State
import { create } from '../create'

//Helpers
import { withMet, withSeen } from './seen.state.helpers'

//Type
import type { SeenType } from './seen.state.type'

const nowSeconds = () => Math.floor(Date.now() / 1000)

/**
 * When this phone last had each session in view: what a session did since is news to the person
 * holding it ("Needs you", a finished dot). It is this phone's own, as the desktop's is its own,
 * and is kept across launches and computers.
 */
export const SeenStore = create<SeenType>()((set) => ({
  sessions: { at: {} },
  actions: {
    load: (at) => set({ sessions: { at } }),
    meet: (sessions) =>
      set((state) => {
        const at = withMet(state.sessions.at, sessions, nowSeconds())

        return at === state.sessions.at ? state : { sessions: { at } }
      }),
    mark: (sessions) =>
      set((state) => {
        const at = withSeen(state.sessions.at, sessions, nowSeconds())

        return at === state.sessions.at ? state : { sessions: { at } }
      }),
    reset: () => {},
  },
}))
