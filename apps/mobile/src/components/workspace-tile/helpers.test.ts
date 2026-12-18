import { expect, test } from 'vitest'

import { withAlpha } from './helpers'

test('a colour is thinned by a percent', () => {
  expect(withAlpha('#3ecf8e', 100)).toBe('#3ecf8eff')
  expect(withAlpha('#3ecf8e', 0)).toBe('#3ecf8e00')
  expect(withAlpha('#3ecf8e', 22)).toBe('#3ecf8e38')
})
