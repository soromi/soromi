import { expect, test } from 'vitest'

import { withUsage } from './accounts.state.helpers'

const login = (account: string, signedIn = true) => ({ account, agent: 'claude', signedIn })

test('a reading of some logins leaves the others as they were', () => {
  const known = [login('work'), login('home')]
  expect(withUsage(known, [login('work', false)], false)).toEqual([
    login('home'),
    login('work', false),
  ])
})

test('a reading of every login takes the place of them all', () => {
  expect(withUsage([login('gone')], [login('work')], true)).toEqual([login('work')])
})
