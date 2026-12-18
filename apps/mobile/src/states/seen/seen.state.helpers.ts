import type { SeenSessions } from '@soromi/core'

//Type
import type { SeenSession } from './seen.state.type'

/** How many sessions are remembered, over every computer: the latest seen. */
export const SEEN_LIMIT = 400

/**
 * With the sessions there are: one met for the first time counts as seen now, since what it did
 * before is not news. The same object when there is none.
 */
export const withMet = (seen: SeenSessions, sessions: SeenSession[], now: number): SeenSessions => {
  const met = sessions.filter((session) => seen[session.id] === undefined)
  if (met.length === 0) return seen

  return trimmed({ ...seen, ...Object.fromEntries(met.map((session) => [session.id, now])) })
}

/**
 * With sessions seen now, or at their latest change if that is later (the computer's clock may be
 * ahead of the phone's). The same object when nothing changes.
 */
export const withSeen = (
  seen: SeenSessions,
  sessions: SeenSession[],
  now: number,
): SeenSessions => {
  const news = sessions
    .map((session) => [session.id, Math.max(now, session.updated ?? 0)] as const)
    .filter(([id, at]) => (seen[id] ?? 0) < at)

  return news.length === 0 ? seen : trimmed({ ...seen, ...Object.fromEntries(news) })
}

/** The latest seen, when there are too many to keep. */
const trimmed = (seen: SeenSessions): SeenSessions => {
  const entries = Object.entries(seen)
  if (entries.length <= SEEN_LIMIT) return seen

  return Object.fromEntries(entries.sort(([, a], [, b]) => b - a).slice(0, SEEN_LIMIT))
}

/** What the phone kept, as it was written; nothing when it cannot be read. */
export const toSeen = (text: string | null): SeenSessions => {
  try {
    const kept: unknown = JSON.parse(text ?? '{}')
    if (typeof kept !== 'object' || kept === null) return {}

    return Object.fromEntries(
      Object.entries(kept).filter((entry): entry is [string, number] => Number.isFinite(entry[1])),
    )
  } catch {
    return {}
  }
}
