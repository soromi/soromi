import { sameLogin } from '@soromi/core'

//Type
import type { LoginUsage } from '@soromi/protocol'

/** What is known of logins' usage with a reading in it; other logins keep theirs. */
export const withUsage = (known: LoginUsage[], read: LoginUsage[], all: boolean): LoginUsage[] =>
  all ? read : [...known.filter((one) => !read.some((login) => sameLogin(login, one))), ...read]
