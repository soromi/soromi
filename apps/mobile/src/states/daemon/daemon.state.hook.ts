import { agentLogKey, contextLimit, workspaceColor } from '@soromi/core'
import { useStore } from 'zustand'

//State
import { DaemonStore } from './daemon.state'

/**
 * @description Every workspace on the computer, with its sessions
 */
export const useDaemonWorkspaces = () => useStore(DaemonStore, (state) => state.workspaces)

/**
 * @description One workspace by name, as the computer last listed it; `undefined` if it has none
 * by that name
 */
export const useDaemonWorkspace = (name: string) =>
  useStore(DaemonStore, (state) => state.workspaces.find((workspace) => workspace.name === name))

/**
 * @description A workspace's colour: the one chosen for it, or the one its name comes to
 */
export const useDaemonWorkspaceColor = (name: string) =>
  useStore(DaemonStore, (state) =>
    workspaceColor(name, state.workspaces.find((workspace) => workspace.name === name)?.color),
  )

/**
 * @description Whether the first workspace list has arrived
 */
export const useDaemonReady = () => useStore(DaemonStore, (state) => state.ready)

/**
 * @description The computer the phone is paired with, and what runs its daemon (the desktop app,
 * a terminal, a service); `null` until it has said
 */
export const useDaemonHost = () => useStore(DaemonStore, (state) => state.host)

/**
 * @description The release of Soromi the computer runs; `null` until it has said
 */
export const useDaemonVersion = () => useStore(DaemonStore, (state) => state.daemonVersion)

/**
 * @description One session's summary, wherever it lives
 */
export const useDaemonSession = (id: string) =>
  useStore(DaemonStore, (state) =>
    state.workspaces.flatMap((workspace) => workspace.sessions).find((s) => s.id === id),
  )

/**
 * @description The folder on the computer a workspace's paths are relative to
 */
export const useDaemonWorkspaceRoot = (workspace: string) =>
  useStore(DaemonStore, (state) => state.workspaces.find((w) => w.name === workspace)?.root)

/**
 * @description The folders a workspace is made of, relative to its root (`.` is the root itself)
 */
export const useDaemonWorkspaceFolders = (workspace: string) =>
  useStore(DaemonStore, (state) => state.workspaces.find((w) => w.name === workspace)?.folders)

/**
 * @description A workspace's terminals, as the daemon lists them for every device; `undefined`
 * when it has none
 */
export const useDaemonWorkspaceShells = (workspace: string) =>
  useStore(DaemonStore, (state) => state.workspaces.find((w) => w.name === workspace)?.shells)

/**
 * @description Whether the Browser tab is on, on the computer
 */
export const useDaemonBrowserEnabled = () =>
  useStore(DaemonStore, (state) => state.browser?.enabled ?? false)

/**
 * @description A workspace's Browser tabs, as the daemon lists them for every device; `undefined`
 * when it has none
 */
export const useDaemonWorkspaceBrowserTabs = (workspace: string) =>
  useStore(DaemonStore, (state) => state.workspaces.find((w) => w.name === workspace)?.browser_tabs)

/**
 * @description Where a watched Browser tab's page is, once it has said
 */
export const useDaemonBrowserPage = (tab: string) =>
  useStore(DaemonStore, (state) => state.browserPages[tab])

/**
 * @description Why a Browser tab could not do what was asked, until it next does
 */
export const useDaemonBrowserFailure = (tab: string) =>
  useStore(DaemonStore, (state) => state.browserFailures[tab])

/**
 * @description The ports something on the computer listens on, as last asked
 */
export const useDaemonLocalPorts = () => useStore(DaemonStore, (state) => state.localPorts)

/**
 * @description What a watched background agent of a session did, as far as the daemon has sent
 * it; `undefined` until it answers
 */
export const useDaemonAgentLog = (session: string, agent: string) =>
  useStore(DaemonStore, (state) => state.agentLogs[agentLogKey(session, agent)])

/**
 * @description One of a session's background agents while the session lists it as at work;
 * `undefined` once it has stopped
 */
export const useDaemonListedAgent = (session: string, agent: string) =>
  useStore(DaemonStore, (state) => {
    for (const workspace of state.workspaces) {
      const listed = workspace.sessions
        .find((one) => one.id === session)
        ?.subagents?.find((sub) => sub.id === agent)
      if (listed) return listed
    }

    return undefined
  })

/**
 * @description The name of the workspace a session belongs to
 */
export const useDaemonWorkspaceName = (session: string) =>
  useStore(
    DaemonStore,
    (state) => state.workspaces.find((w) => w.sessions.some((s) => s.id === session))?.name,
  )

/**
 * @description Which account each agent runs under, in the workspace a session belongs to
 */
export const useDaemonBindings = (session: string) =>
  useStore(
    DaemonStore,
    (state) => state.workspaces.find((w) => w.sessions.some((s) => s.id === session))?.accounts,
  )

/**
 * @description The account profiles on the computer, empty until the daemon has sent them
 */
export const useDaemonAccounts = () => useStore(DaemonStore, (state) => state.accounts)

/**
 * @description Whether a login (`loginKey`) is signed in, once the daemon has checked it
 */
export const useDaemonSignedIn = (key: string | null) =>
  useStore(DaemonStore, (state) => (key ? state.providerStatus[key] : undefined))

/**
 * @description How a login's sign-in is going, from whichever device started it
 */
export const useDaemonSignIn = (key: string | null) =>
  useStore(DaemonStore, (state) => (key ? state.signIns[key] : undefined))

/**
 * @description A provider's models, or `undefined` when it lists none or the list has not arrived
 */
export const useDaemonModels = (agent: string | undefined) =>
  useStore(DaemonStore, (state) => (agent ? state.models[agent] : undefined))

/**
 * @description The size of the context window a session's model has
 */
export const useDaemonContextLimit = (agent: string | undefined, model: string | null) =>
  useStore(DaemonStore, (state) => contextLimit(state.models, agent, model))

/**
 * @description The slash commands a session's provider offers, once the daemon has sent them
 */
export const useDaemonCommands = (id: string) =>
  useStore(DaemonStore, (state) => state.commands[id])

/**
 * @description How far a session's chat goes in the daemon's log, which names the files in it
 */
export const useDaemonChatCursor = (id: string) =>
  useStore(DaemonStore, (state) => state.chatCursor[id])

/**
 * @description The chat events held for a session
 */
export const useDaemonChat = (id: string) => useStore(DaemonStore, (state) => state.chat[id])

/**
 * @description The reply streaming in for a session, empty when nothing is
 */
export const useDaemonStreaming = (id: string) =>
  useStore(DaemonStore, (state) => state.chatDelta[id] ?? '')

/**
 * @description Whether a reply is streaming in for a session: changes when one starts and when it
 * ends, not as it grows
 */
export const useDaemonReplying = (id: string) =>
  useStore(DaemonStore, (state) => (state.chatDelta[id] ?? '') !== '')

/**
 * @description Tool calls in a session waiting to be allowed or denied
 */
export const useDaemonApprovals = (id: string) =>
  useStore(DaemonStore, (state) => state.chatApproval[id])

/**
 * @description Whether the daemon holds messages older than the ones loaded
 */
export const useDaemonHasEarlier = (id: string) =>
  useStore(DaemonStore, (state) => state.chatEarlier[id] ?? false)

/**
 * @description A workspace's earlier conversations as the daemon last listed them, with the
 * search they answer; `undefined` until it has
 */
export const useDaemonConversations = (workspace: string) =>
  useStore(DaemonStore, (state) => state.conversations[workspace])

/**
 * @description A session's slash commands and skills, once the daemon has sent them
 */
export const useDaemonSkills = (id: string) => useStore(DaemonStore, (state) => state.skills[id])

/**
 * @description The device in control of the sessions, or `null` when it is this phone
 */
export const useDaemonControlHolder = () => useStore(DaemonStore, (state) => state.controlHolder)

/**
 * @description Whether this phone is in control of the sessions
 */
export const useDaemonInControl = () =>
  useStore(DaemonStore, (state) => state.controlHolder === null)

/**
 * @description The message a review opens with as the person wrote it: `null` for Soromi's own,
 * `undefined` until the daemon has said
 */
export const useDaemonReviewTemplate = () => useStore(DaemonStore, (state) => state.reviewTemplate)

/**
 * @description Which logins (`loginKey`) are signed in, as far as the daemon has checked
 */
export const useDaemonProviderStatus = () => useStore(DaemonStore, (state) => state.providerStatus)

/**
 * @description How each login's sign-in (`loginKey`) is going
 */
export const useDaemonSignIns = () => useStore(DaemonStore, (state) => state.signIns)
