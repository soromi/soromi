import type { Login } from '@soromi/core'
import type { LoginUsage, UsageWindow } from '@soromi/protocol'

//Type
import type { SegmentedOption } from '@/components'

/** Whose usage is shown: the accounts a workspace runs under, or every one there is. */
export type UsageScope = 'workspace' | 'all'

/** An account's logins, with what each has used. */
export type AccountUsage = { account: string; logins: LoginUsage[] }

export type AccountCardProps = {
  group: AccountUsage
  /** Unix seconds: what the windows' resets are counted from. */
  now: number
  /** Without a card of its own: on a sheet, which is one already. */
  bare?: boolean
}

export type LoginProps = {
  login: LoginUsage
  now: number
}

export type UsageListProps = {
  /** The logins the workspace runs under; with none, only every account's is shown. */
  logins: Login[]
  now: number
  bare?: boolean
}

export type UsageLineProps = {
  workspace: string
  /** The session in front, whose login the line shows. */
  session: string
}

export type UsageSheetProps = {
  visible: boolean
  logins: Login[]
  now: number
  onClose: () => void
}

export type WindowBarProps = {
  window: UsageWindow
  now: number
}

export type UsageConfig = {
  title: string
  scopes: Array<SegmentedOption & { id: UsageScope }>
  loading: string
  /** No reading yet, and no link to ask for one. */
  offline: string
  /** The computer read nothing: no session, or no agent signed in. */
  empty: string
  /** The sheet's button, while it can be pressed and while its reading is under way. */
  again: { label: string; busy: string }
  /** Under a chat's box: the session's login, and how full its fullest window is. */
  line: {
    /** What a tap does, for a screen reader. */
    hint: string
  }
}
