import type { AccountLogin, AccountView, NewAgentRow } from '@soromi/core'
import type { SignInStep } from '@soromi/protocol'
import type { ReactNode } from 'react'

//Type
import type { SegmentedOption } from '@/components'

export type FieldProps = {
  label: string
  /** A line under the label: what the setting does. */
  hint?: string
  children: ReactNode
}

export type SwitchRowProps = {
  label: string
  /** Under it: what turning it on does. */
  hint?: string
  value: boolean
  onChange: (value: boolean) => void
}

export type AddAccountProps = {
  agent: string
  /** The accounts it could be bound to besides. */
  spare: string[]
  onAdd: (agent: string, account: string) => void
}

export type SaveBarProps = {
  /** The computer is saving it. */
  pending: boolean
  /** Why the computer could not, when it could not. */
  error: string | null
  /** Whether what is set can be saved at all: a workspace needs a folder. */
  valid: boolean
  onSave: () => void
  onDiscard: () => void
}

/** The parts of a workspace's settings, one on screen at a time. */
export type SettingsTab = 'general' | 'agents' | 'integrations' | 'advanced'

/** A colour to give a workspace, with its name. */
export type Swatch = { hex: string; label: string }

export type ColorSwatchProps = {
  color: string
  label: string
  selected: boolean
  onSelect: (color: string) => void
}

export type ColorFieldProps = {
  /** The workspace's name, whose letters its tile has. */
  name: string
  /** Every workspace's name, which decides how many letters tell this one apart. */
  names: string[]
  color: string
  onChange: (color: string) => void
}

export type NewAgentProps = {
  row: NewAgentRow
  onChange: (agent: string, change: { on?: boolean; account?: string }) => void
}

export type AccountEntryProps = {
  account: AccountView
  /** What its integrations come to; absent while none is listed yet. */
  integrations: { text: string; warn: boolean } | undefined
  onOpen: (name: string) => void
}

export type LoginRowProps = {
  account: string
  login: AccountLogin
}

export type FoldersFieldProps = {
  /** The folders chosen, absolute. */
  folders: string[]
  onChange: (folders: string[]) => void
}

export type ChosenFolderProps = {
  path: string
  onRemove: (path: string) => void
}

export type FolderPickerProps = {
  visible: boolean
  /** A folder was chosen: its absolute path. */
  onPick: (path: string) => void
  onClose: () => void
}

export type FolderEntryProps = {
  name: string
  /** Its absolute path, which a tap opens. */
  path: string
  onOpen: (path: string) => void
}

export type AgentAccountsProps = {
  agent: string
  /** The accounts it is bound to, in order. */
  chosen: string[]
  /** The accounts it could be bound to besides. */
  spare: string[]
  onAdd: (agent: string, account: string) => void
  onRemove: (agent: string, account: string) => void
}

export type NewAccountProps = {
  visible: boolean
  /** The agent it is for: the login it is made with. */
  agent: string
  /** Made, under this name. */
  onCreated: (account: string) => void
  onClose: () => void
}

/** Where a new account signs in: a folder of its own, or one the agent already uses. */
export type AccountFolder = 'new' | 'existing'

export type SignInProps = {
  visible: boolean
  agent: string
  account: string
  /** The folder the account keeps the agent's login in. */
  configDir: string
  /** How its sign-in is going, while one is. */
  step: SignInStep | undefined
  onClose: () => void
}

export type AccountRowProps = {
  agent: string
  account: string
  /** The agent's first account: the one its sessions start under. */
  first: boolean
  /** Whether it can be taken off: an agent keeps at least one account. */
  removable: boolean
  onRemove: (agent: string, account: string) => void
}

export type WorkspacesConfig = {
  /** What the ways in say, for a screen reader. */
  open: { create: string; settings: string }
  create: {
    title: string
    about: string
    name: string
    namePlaceholder: string
    folders: string
    agents: string
    agentsHint: string
    /** Over an agent's accounts to pick from, and what a tap on the one it has does. */
    account: (agent: string) => string
    accountHint: string
    noAccount: string
    submit: string
    pending: string
    importFile: string
    importHint: string
  }
  color: {
    title: string
    hint: string
    /** In the box the colour is shown behind. */
    preview: string
    /** How tall the preview is, in points. */
    height: number
    /** What a colour that is none of the app's is called. */
    custom: string
  }
  /** The accounts on the computer, reached from the app's settings. */
  accounts: {
    title: string
    about: string
    readOnly: string
    logins: string
    noLogins: string
    own: string
    signedOut: (agents: string) => string
  }
  folders: {
    add: string
    none: string
    remove: string
    picker: {
      title: string
      up: string
      use: string
      empty: string
      loading: string
      enter: string
    }
  }
  settings: {
    title: string
    /** The parts it is in, as the tabs at its top. */
    tabs: Array<SegmentedOption & { id: SettingsTab }>
    name: string
    folders: string
    foldersHint: string
    agents: string
    agentsHint: string
    integrations: string
    integrationsHint: string
    /** Beside an agent's first account. */
    defaultAccount: string
    addAccount: string
    removeAccount: string
    instructions: string
    instructionsHint: string
    instructionsPlaceholder: string
    notifications: string
    notify: string
    notifyHint: string
    /** What the save bar says, and its buttons. */
    unsaved: string
    discard: string
    save: string
    pending: string
    share: string
    export: string
    exportHint: string
    exported: (path: string) => string
    danger: string
    remove: string
    removeHint: string
    confirm: { title: string; message: string; cancel: string; confirm: string }
    missing: string
  }
  /** Making an account on the computer, for one agent. */
  newAccount: {
    /** At the end of the accounts to pick from. */
    action: string
    /** The value that option stands for among the accounts. */
    value: string
    title: (agent: string) => string
    name: string
    namePlaceholder: string
    folder: string
    folders: Array<SegmentedOption & { id: AccountFolder }>
    newHint: (path: string) => string
    existingPlaceholder: string
    existingHint: string
    /** The name is an account's already: the agent's login is added to it. */
    merges: (agent: string) => string
    create: string
    /** How long a sheet takes to leave: iOS shows no other over one still leaving. */
    sheetDelayMs: number
  }
  /** Signing an account's agent in, from its row. */
  signIn: {
    /** Under the account's name. */
    signedOut: string
    signedIn: string
    unknown: string
    signingIn: string
    action: string
    resume: string
    title: (agent: string) => string
    account: (account: string) => string
    starting: (agent: string) => string
    checking: string
    /** The page shows a code to bring back. */
    paste: (agent: string) => string
    /** The page asks for this one-time code. */
    enter: (agent: string) => string
    /** The computer's browser opened on it, from a sign-in started there. */
    opened: (agent: string) => string
    /** The same, from a sign-in that can only be finished on the computer. */
    startedThere: (agent: string) => string
    restartHere: string
    byItself: string
    openPage: string
    copy: string
    copied: string
    placeholder: string
    send: string
    done: string
    retry: string
    cancel: string
    close: string
  }
}
