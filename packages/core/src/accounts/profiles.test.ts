import { expect, test } from 'vitest'

import { accountFolder, accountNameProblem, withLogin } from './profiles'

test('a new account keeps each agent in a folder of its own', () => {
  expect(accountFolder('work', 'claude')).toBe('~/.soromi/accounts/work/claude')
})

test('an account is named as a folder can safely be', () => {
  expect(accountNameProblem('work')).toBeNull()
  expect(accountNameProblem('client-a_2.0')).toBeNull()
  expect(accountNameProblem('my work')).not.toBeNull()
  expect(accountNameProblem('a/b')).not.toBeNull()
  expect(accountNameProblem('..')).not.toBeNull()
  // The computer user's own login.
  expect(accountNameProblem('personal')).not.toBeNull()
})

test('a login added to an account of that name keeps its others', () => {
  const profiles = [{ name: 'work', providers: { claude: { configDir: '~/.claude-work' } } }]

  expect(withLogin(profiles, 'work', 'codex', '~/.soromi/accounts/work/codex')).toEqual({
    name: 'work',
    providers: {
      claude: { configDir: '~/.claude-work' },
      codex: { configDir: '~/.soromi/accounts/work/codex' },
    },
  })
  expect(withLogin(profiles, 'side', 'claude', '~/.claude')).toEqual({
    name: 'side',
    providers: { claude: { configDir: '~/.claude' } },
  })
})
