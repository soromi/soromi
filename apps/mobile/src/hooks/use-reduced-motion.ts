import { useSyncExternalStore } from 'react'
import { AccessibilityInfo } from 'react-native'

// Asked of the phone once and followed from then on, for every part of the app that moves: a
// status dot or a shimmer on each row of a list would otherwise each ask, and each listen.
let reduced = false
let followed = false
const listeners = new Set<() => void>()

const set = (on: boolean) => {
  if (on === reduced) return
  reduced = on
  for (const listener of listeners) listener()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  if (!followed) {
    followed = true
    void AccessibilityInfo.isReduceMotionEnabled().then(set)
    AccessibilityInfo.addEventListener('reduceMotionChanged', set)
  }

  return () => {
    listeners.delete(listener)
  }
}

const read = () => reduced

/** Whether the person asked the phone for less movement, followed as it changes. */
export const useReducedMotion = (): boolean => useSyncExternalStore(subscribe, read, read)
