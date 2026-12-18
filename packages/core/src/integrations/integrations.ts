//Utils
import { workspaceInitials } from '../sessions/list'
import { DEFAULT_ACCOUNT } from '../workspaces/setup'
import { type BrandHints, integrationBrand } from './brand'
import type { IntegrationAuth, IntegrationPreset } from './catalog'

//Types
import type {
  AccountProfile,
  Integration,
  IntegrationEdit,
  IntegrationScope,
  IntegrationSpec,
  IntegrationTransport,
  IntegrationValueEdit,
} from '@soromi/protocol'

/** The agents Soromi manages integrations for, in the order the settings show them. */
export const INTEGRATION_AGENTS = ['claude', 'codex'] as const
export type IntegrationAgent = (typeof INTEGRATION_AGENTS)[number]

export const isIntegrationAgent = (agent: string): agent is IntegrationAgent =>
  (INTEGRATION_AGENTS as readonly string[]).includes(agent)

/** Whether an agent reaches servers over a transport: Codex speaks streamable HTTP, not SSE. */
export function agentTakesTransport(agent: string, transport: IntegrationTransport): boolean {
  return !(agent === 'codex' && transport === 'sse')
}

/** Whether an agent can use a preset: by how it is reached, and if it is made for that agent. */
export function agentTakesPreset(agent: string, preset: IntegrationPreset): boolean {
  return agentTakesTransport(agent, preset.transport) && (preset.agents?.includes(agent) ?? true)
}

/** The transports an agent offers in the form, in the order shown. */
export function transportsFor(agent: string): IntegrationTransport[] {
  return (['http', 'sse', 'stdio'] as const).filter((transport) =>
    agentTakesTransport(agent, transport),
  )
}

/** The accounts an agent's integrations can be set up for: `personal` (the agent's own config
 * dir), then every profile that binds the agent, as the profiles are listed. */
export function integrationAccounts(profiles: AccountProfile[], agent: string): string[] {
  const bound = profiles
    .filter((profile) => profile.providers?.[agent] != null)
    .map((profile) => profile.name)
    .filter((name) => name !== DEFAULT_ACCOUNT)
  return [DEFAULT_ACCOUNT, ...bound]
}

/** Where an agent's integrations for an account are kept in the store. */
export const integrationsKey = (agent: string, account: string) => `${agent}/${account}`

/** A header or variable row of the form. */
export interface KeyValue {
  key: string
  value: string
}

/** What the add form holds, in the person's words: one line of arguments, a token apart from
 * the headers, and so on. `specFromForm` turns it into the daemon's shape. */
export interface IntegrationForm {
  name: string
  transport: IntegrationTransport
  url: string
  auth: IntegrationAuth
  token: string
  headers: KeyValue[]
  command: string
  args: string
  env: KeyValue[]
  /** What a preset asked for, when one was picked. */
  param: string
  preset?: IntegrationPreset
}

export const EMPTY_INTEGRATION_FORM: IntegrationForm = {
  name: '',
  transport: 'http',
  url: '',
  auth: 'oauth',
  token: '',
  headers: [],
  command: '',
  args: '',
  env: [],
  param: '',
}

/** The form a preset fills in, before the person's own touches. */
export function formFromPreset(preset: IntegrationPreset): IntegrationForm {
  return {
    ...EMPTY_INTEGRATION_FORM,
    name: preset.id,
    transport: preset.transport,
    url: preset.url ?? '',
    auth: preset.auth,
    command: preset.command ?? '',
    args: (preset.args ?? []).map(quoteArg).join(' '),
    env: Object.entries(preset.env ?? {}).map(([key, value]) => ({ key, value })),
    preset,
  }
}

/** What an integration's name may be: what the agents take as a server's name. */
const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/

/**
 * A name the agents take, made from one they don't (`Nango ChatAgent` → `Nango-ChatAgent`): what
 * they refuse becomes a dash. `null` when the name is fine as it is, or nothing of it is left.
 */
export function integrationNameFix(name: string): string | null {
  const trimmed = name.trim()
  if (!trimmed || NAME.test(trimmed)) return null
  const fixed = trimmed
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^[^A-Za-z0-9]+/, '')
    .slice(0, 64)
    .replace(/[-.]+$/, '')

  return NAME.test(fixed) ? fixed : null
}

/** Why the form cannot be added yet, in a few words; `null` when it can. */
export function formProblem(agent: string, form: IntegrationForm): string | null {
  const name = form.name.trim()
  if (!name) return 'Give it a name.'
  if (!NAME.test(name)) {
    return /\s/.test(name)
      ? 'A name can’t have spaces: use letters, digits, dots, dashes or underscores.'
      : 'Name it with letters, digits, dots, dashes or underscores.'
  }
  if (!agentTakesTransport(agent, form.transport)) {
    return `${agentName(agent)} doesn't take the SSE transport.`
  }
  const param = form.preset?.param
  if (param && !param.optional && !form.param.trim())
    return `Give the ${param.label.toLowerCase()}.`
  if (form.transport === 'stdio') {
    if (!form.command.trim()) return 'Give the command that runs the server.'
  } else {
    const url = form.url.trim()
    if (!/^https?:\/\/\S+$/.test(url)) return 'Give the server’s address, starting with https://.'
    if (form.auth === 'token' && !form.token.trim()) return 'Paste the token.'
  }
  if ([...form.headers, ...form.env].some((row) => row.value.trim() && !row.key.trim())) {
    return 'Every header and variable needs a name.'
  }
  return null
}

/** The daemon's shape of the form: a token as the `Authorization` header, the arguments split as
 * a shell would, a preset's parameter put where it goes, and empty rows dropped. */
export function specFromForm(form: IntegrationForm): IntegrationSpec {
  const value = form.param.trim()
  const param = form.preset?.param
  const headers = rowsOf(form.headers)
  const env = rowsOf(form.env)
  if (form.transport === 'stdio') {
    let args = splitArgs(form.args)
    if (param?.into === 'arg') {
      args = args.map((arg) => arg.replace('{value}', value))
    } else if (param?.into === 'env' && param.env && value) {
      env[param.env] = value
    }
    return { transport: 'stdio', command: form.command.trim(), args, headers: {}, env }
  }
  let url = form.url.trim()
  if (param?.into === 'url') {
    if (value) {
      url = url.includes('{value}')
        ? url.replace('{value}', encodeURIComponent(value))
        : `${url}${url.includes('?') ? '&' : '?'}project_ref=${encodeURIComponent(value)}`
    } else {
      url = url.replace(/[?&]?[^?&=]*=\{value\}/, '').replace('{value}', '')
    }
  }
  if (form.auth === 'token' && form.token.trim()) {
    headers.Authorization = `Bearer ${form.token.trim()}`
  }
  const client = form.auth === 'oauth' ? form.preset?.client : undefined
  return { transport: form.transport, url, headers, args: [], env: {}, client }
}

function rowsOf(rows: KeyValue[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (const row of rows) {
    const key = row.key.trim()
    if (key) out[key] = row.value
  }
  return out
}

/** One line of arguments as a shell would split it: on spaces, with quotes keeping a piece
 * together and dropped from it. */
export function splitArgs(line: string): string[] {
  const args: string[] = []
  let current = ''
  let quote: '"' | "'" | null = null
  let any = false
  for (const char of line) {
    if (quote) {
      if (char === quote) quote = null
      else current += char
    } else if (char === '"' || char === "'") {
      quote = char
      any = true
    } else if (/\s/.test(char)) {
      if (any || current) args.push(current)
      current = ''
      any = false
    } else {
      current += char
    }
  }
  if (any || current) args.push(current)
  return args
}

/** An argument as the form writes it back: quoted when it has a space. */
function quoteArg(arg: string): string {
  return /\s/.test(arg) || arg === '' ? `"${arg.replace(/"/g, '\\"')}"` : arg
}

/** The server config as a file would have it, pasted: a `{ "mcpServers": { … } }` file (Claude's
 * shape, also what most servers' docs show), a bare `{ "name": { … } }` map, or one server on its
 * own (named by `fallbackName`). Each server may be in Claude's spelling (`type`, `url`,
 * `headers`, `command`, `args`, `env`) or Codex's (`url`, `http_headers`; `command`, `args`,
 * `env`). */
export function parseIntegrationJson(
  text: string,
  fallbackName = '',
): { entries: { name: string; spec: IntegrationSpec }[] } | { error: string } {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    return { error: `Not JSON yet: ${(error as Error).message.replace(/^JSON\.Parse: /, '')}` }
  }
  if (!isRecord(parsed)) return { error: 'Paste an object, like { "mcpServers": { … } }.' }
  const servers = isRecord(parsed.mcpServers)
    ? parsed.mcpServers
    : isRecord(parsed.mcp_servers)
      ? parsed.mcp_servers
      : null
  if (servers) return entriesOf(servers)
  if (specOf(parsed)) {
    const name = fallbackName.trim()
    if (!name) return { error: 'This is one server: give it a name above.' }
    return entriesOf({ [name]: parsed })
  }
  return entriesOf(parsed)
}

function entriesOf(
  servers: Record<string, unknown>,
): { entries: { name: string; spec: IntegrationSpec }[] } | { error: string } {
  const entries: { name: string; spec: IntegrationSpec }[] = []
  for (const [name, value] of Object.entries(servers)) {
    const spec = specOf(value)
    if (!spec) return { error: `"${name}" has neither a url nor a command.` }
    entries.push({ name, spec })
  }
  if (entries.length === 0) return { error: 'No servers in there.' }
  return { entries }
}

/** One server object in either agent's spelling, or `null` when it is not one. */
function specOf(value: unknown): IntegrationSpec | null {
  if (!isRecord(value)) return null
  const text = (key: string) => (typeof value[key] === 'string' ? (value[key] as string) : '')
  const kind = text('type')
  const url = text('url')
  const command = text('command')
  if (url && kind !== 'stdio') {
    const transport: IntegrationTransport = kind === 'sse' ? 'sse' : 'http'
    return {
      transport,
      url,
      headers: stringsOf(value.headers ?? value.http_headers),
      args: [],
      env: {},
    }
  }
  if (command) {
    return {
      transport: 'stdio',
      command,
      args: Array.isArray(value.args) ? value.args.filter((arg) => typeof arg === 'string') : [],
      headers: {},
      env: stringsOf(value.env),
    }
  }
  return null
}

function stringsOf(value: unknown): Record<string, string> {
  if (!isRecord(value)) return {}
  const out: Record<string, string> = {}
  for (const [key, item] of Object.entries(value)) if (typeof item === 'string') out[key] = item
  return out
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** How an integration is reached, with its tool count once known: "Remote · 31 tools". */
export function integrationDetail(item: Integration): string {
  const how =
    item.scope === 'connector'
      ? 'Connector'
      : item.scope === 'plugin'
        ? 'Plugin'
        : item.transport === 'stdio'
          ? 'Local command'
          : item.transport === 'sse'
            ? 'Remote (SSE)'
            : 'Remote'
  const tools = item.tools?.length
  return item.enabled && tools ? `${how} · ${tools} ${tools === 1 ? 'tool' : 'tools'}` : how
}

/** The integrations by where the agent has them from, the account's own first. */
export function groupIntegrations(
  items: Integration[],
): { scope: IntegrationScope; label: string; items: Integration[] }[] {
  const groups: { scope: IntegrationScope; label: string }[] = [
    { scope: 'account', label: 'This account' },
    { scope: 'project', label: 'Only in some projects' },
    { scope: 'connector', label: 'claude.ai connectors' },
    { scope: 'plugin', label: 'From plugins' },
  ]
  return (
    groups
      .map((group) => ({ ...group, items: items.filter((item) => item.scope === group.scope) }))
      // A claude.ai account lists many connectors it was never signed in to: those last.
      .map((group) => ({
        ...group,
        items:
          group.scope === 'connector'
            ? [
                ...group.items.filter((item) => item.status === 'connected'),
                ...group.items.filter((item) => item.status !== 'connected'),
              ]
            : group.items,
      }))
      .filter((group) => group.items.length > 0)
  )
}

/** An argument while it is edited: one it has (at `keep`, its text masked when `hidden`), or new. */
export interface ArgDraft {
  keep?: number
  hidden: boolean
  was: string
  value: string
}

/** A header or variable while it is edited; `kept` when it has a value now, which is not shown. */
export interface ValueDraft {
  name: string
  kept: boolean
  value: string
}

export interface IntegrationDraft {
  url: string
  command: string
  args: ArgDraft[]
  headers: ValueDraft[]
  env: ValueDraft[]
}

/** What an edit starts from. What is masked starts blank: left so, it is kept as it is. */
export function draftOf(item: Integration): IntegrationDraft {
  const kept = (names: string[]) => names.map((name) => ({ name, kept: true, value: '' }))
  return {
    url: item.url && !item.url.hidden ? item.url.value : '',
    command: item.command ?? '',
    args: item.args.map((arg, keep) => ({
      keep,
      hidden: arg.hidden,
      was: arg.value,
      value: arg.hidden ? '' : arg.value,
    })),
    headers: kept(item.headers),
    env: kept(item.env),
  }
}

/** Why a draft cannot be saved, in a few words; `null` when it can. */
export function draftProblem(item: Integration, draft: IntegrationDraft): string | null {
  if (item.transport === 'stdio') {
    if (!draft.command.trim()) return 'Give the command that runs the server.'
  } else {
    const url = draft.url.trim()
    if (!url ? !item.url?.hidden : !/^(https?:\/\/|\$\{)\S+$/.test(url)) {
      return 'Give the server’s address, starting with https://.'
    }
  }
  const names = new Set<string>()
  for (const row of item.transport === 'stdio' ? draft.env : draft.headers) {
    const name = row.name.trim()
    if (!name && !row.value) continue
    if (!name) return 'Every header and variable needs a name.'
    if (names.has(name)) return `${name} is there twice.`
    if (!row.kept && !row.value) return `Give ${name} a value.`
    names.add(name)
  }
  return null
}

/** What a draft changes, and nothing it does not; `null` when that is nothing. */
export function editOf(item: Integration, draft: IntegrationDraft): IntegrationEdit | null {
  const edit: IntegrationEdit = {}
  const start = draftOf(item)
  if (item.transport === 'stdio') {
    if (draft.command.trim() !== start.command) edit.command = draft.command.trim()
    const args = draft.args
      .map((arg) => {
        const same = arg.keep != null && (arg.hidden ? !arg.value : arg.value === arg.was)
        return same ? { keep: arg.keep } : { value: arg.value }
      })
      // A row left blank is no argument.
      .filter((arg) => arg.keep != null || arg.value)
    const untouched = args.length === start.args.length && args.every((arg, at) => arg.keep === at)
    if (!untouched) edit.args = args
    edit.env = valuesEdit(item.env, draft.env)
  } else {
    const url = draft.url.trim()
    if (url && url !== start.url) edit.url = url
    edit.headers = valuesEdit(item.headers, draft.headers)
  }
  return Object.values(edit).some((part) => part !== undefined) ? edit : null
}

function valuesEdit(now: string[], rows: ValueDraft[]): IntegrationValueEdit[] | undefined {
  const edits = rows
    .filter((row) => row.name.trim())
    .map((row) =>
      row.value ? { name: row.name.trim(), value: row.value } : { name: row.name.trim() },
    )
  const untouched =
    edits.length === now.length &&
    edits.every((edit) => !('value' in edit) && now.includes(edit.name))
  return untouched ? undefined : edits
}

/** The badge on an integration: how it stands, or none when nothing is known of it yet. */
export function integrationStatusLabel(
  item: Integration,
): { label: string; tone: 'ok' | 'warn' | 'bad' | 'off' } | null {
  if (!item.enabled) return { label: 'Off', tone: 'off' }
  switch (item.status) {
    case 'connected':
      return { label: 'Connected', tone: 'ok' }
    case 'needs_login':
      return { label: 'Sign in needed', tone: 'warn' }
    case 'failed':
      return { label: "Couldn't start", tone: 'bad' }
    default:
      return null
  }
}

/** Whether a remote integration offers a sign-in: it says it needs one, or nothing is known yet
 * of it (Codex does not try its servers until a session does). */
export function integrationCanLogin(item: Integration): boolean {
  return (
    item.scope === 'account' &&
    item.enabled &&
    item.transport !== 'stdio' &&
    (item.status === 'needs_login' || item.status === 'unknown')
  )
}

/** The letters on an integration's tile: its brand's, else its name's initials. */
export function integrationMark(hints: BrandHints): string {
  const name = hints.name.replace(/^claude\.ai /, '').replace(/^plugin:.*:/, '')
  return integrationBrand(hints)?.mark ?? workspaceInitials(name, [])
}

function agentName(agent: string): string {
  return agent.charAt(0).toUpperCase() + agent.slice(1)
}
