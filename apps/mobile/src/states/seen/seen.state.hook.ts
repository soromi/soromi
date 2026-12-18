//State
import { SeenStore } from './seen.state'

/**
 * @description When this phone last had each session in view, by id
 */
export const useSeenSessions = () => SeenStore((state) => state.sessions.at)

/**
 * @description Seen actions: a stable reference, so no shallow compare needed
 */
export const useSeenActions = () => SeenStore((state) => state.actions)
