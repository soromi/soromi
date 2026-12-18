import { groupLoginUsage, sameLogin, usageAgentName, usagePeak, usageResets } from '@soromi/core'

//Constants
import { USAGE } from './constants/usage'

//Type
import type { Login } from '@soromi/core'
import type { LoginUsage, UsageWindow } from '@soromi/protocol'
import type { AccountUsage } from './types'

/** A plan as the account names it, each word capitalized: `max` reads "Max". */
export const getPlanLabel = (plan: string): string =>
  plan.replace(
    /(^|[\s_-])(\w)/g,
    (_, gap: string, letter: string) => `${gap === '_' ? ' ' : gap}${letter.toUpperCase()}`,
  )

/** When a window rolls over, under its bar; `null` when the computer did not say. */
export const getResetText = (window: UsageWindow, now: number): string | null =>
  window.resetsAt === undefined ? null : usageResets(window.resetsAt, now)

export const getAccountKey = (group: AccountUsage): string => group.account

export const getLoginKey = (login: LoginUsage): string => `${login.account}/${login.agent}`

/** Logins' usage by account: those of `logins`, or every one's. */
export const toAccounts = (usage: LoginUsage[], logins: Login[], all: boolean): AccountUsage[] =>
  groupLoginUsage(usage, all ? undefined : logins)

/** How full a login's fullest window is, as last read; `null` when that is not known. */
export const getPeak = (usage: LoginUsage[], login: Login | undefined): number | null =>
  login ? usagePeak(usage.find((one) => sameLogin(one, login))?.usage) : null

/** The chat's usage line as a screen reader says it: "Usage: work, Claude 9%". */
export const getLineLabel = (login: Login, peak: number | null): string =>
  `${USAGE.title}: ${login.account}, ${usageAgentName(login.agent)}${peak === null ? '' : ` ${peak}%`}`
