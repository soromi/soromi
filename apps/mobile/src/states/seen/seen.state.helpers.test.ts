import { expect, test } from 'vitest'

import { SEEN_LIMIT, toSeen, withMet, withSeen } from './seen.state.helpers'

test('a session met for the first time counts as seen, and stays at that', () => {
  const met = withMet({}, [{ id: 'a' }], 100)
  expect(met).toEqual({ a: 100 })
  expect(withMet(met, [{ id: 'a' }], 200)).toBe(met)
})

test('a session is seen at its latest change when that is past the clock here', () => {
  expect(withSeen({ a: 100 }, [{ id: 'a', updated: 300 }], 200)).toEqual({ a: 300 })
  const seen = { a: 300 }
  expect(withSeen(seen, [{ id: 'a' }], 200)).toBe(seen)
})

test('only the latest seen are remembered', () => {
  const many = Array.from({ length: SEEN_LIMIT }, (_, at) => ({ id: `s${at}`, updated: at + 10 }))
  const seen = withSeen(withSeen({}, many, 1), [{ id: 'new' }], 10_000)
  expect(Object.keys(seen)).toHaveLength(SEEN_LIMIT)
  expect(seen.new).toBe(10_000)
  expect(seen.s0).toBeUndefined()
})

test('what cannot be read is nothing', () => {
  expect(toSeen(null)).toEqual({})
  expect(toSeen('[')).toEqual({})
  expect(toSeen('{"a":5,"b":"x"}')).toEqual({ a: 5 })
})
