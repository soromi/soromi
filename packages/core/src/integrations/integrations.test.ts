import { describe, expect, it } from 'vitest'

import { integrationApp, integrationBrand } from './brand'
import { INTEGRATION_CATALOG, integrationPreset } from './catalog'
import {
  EMPTY_INTEGRATION_FORM,
  agentTakesPreset,
  agentTakesTransport,
  draftOf,
  draftProblem,
  editOf,
  groupIntegrations,
  formFromPreset,
  formProblem,
  integrationNameFix,
  integrationAccounts,
  integrationCanLogin,
  integrationDetail,
  integrationMark,
  integrationStatusLabel,
  parseIntegrationJson,
  specFromForm,
  splitArgs,
  transportsFor,
} from './integrations'

import type { AccountProfile, Integration } from '@soromi/protocol'

const preset = (id: string) => {
  const found = integrationPreset(id)
  if (!found) throw new Error(`no preset ${id}`)
  return found
}

const item = (over: Partial<Integration>): Integration => ({
  id: 'account:linear',
  name: 'linear',
  scope: 'account',
  source: '~/.claude.json',
  transport: 'http',
  url: { value: 'https://mcp.linear.app/mcp', hidden: false },
  args: [],
  headers: [],
  env: [],
  extras: [],
  offIn: [],
  revision: 'r',
  enabled: true,
  status: 'unknown',
  ...over,
})

const tools = (count: number) => Array.from({ length: count }, (_, at) => `t${at}`)

describe('the catalog', () => {
  it('names each preset once, reachable by both agents', () => {
    const ids = INTEGRATION_CATALOG.map((preset) => preset.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const preset of INTEGRATION_CATALOG) {
      expect(agentTakesTransport('claude', preset.transport)).toBe(true)
      expect(agentTakesTransport('codex', preset.transport)).toBe(true)
      expect(agentTakesPreset('claude', preset)).toBe(true)
      if (preset.transport === 'stdio') expect(preset.command).toBeTruthy()
      else expect(preset.url).toMatch(/^https:\/\//)
    }
    expect(integrationPreset('GitHub')?.id).toBe('github')
    expect(integrationPreset('jira & confluence')?.id).toBe('atlassian')
    expect(integrationPreset('mine')).toBeUndefined()
  })

  it('fills the form in, with what it still needs from the person', () => {
    const linear = formFromPreset(preset('linear'))
    expect(linear.name).toBe('linear')
    expect(linear.url).toBe('https://mcp.linear.app/mcp')
    expect(linear.auth).toBe('oauth')
    expect(formProblem('claude', linear)).toBeNull()

    const database = formFromPreset(preset('database'))
    expect(database.transport).toBe('stdio')
    expect(database.args).toBe('-y @bytebase/dbhub --transport stdio')
    expect(formProblem('claude', database)).toBe('Give the connection string.')
    const spec = specFromForm({ ...database, param: 'postgres://u:p@localhost/db' })
    // The password stays off the command line.
    expect(spec.args.join(' ')).not.toContain('postgres')
    expect(spec.env).toEqual({ DSN: 'postgres://u:p@localhost/db' })

    const supabase = formFromPreset(preset('supabase'))
    expect(formProblem('claude', supabase)).toBeNull()
    expect(specFromForm(supabase).url).toBe('https://mcp.supabase.com/mcp')
    expect(specFromForm({ ...supabase, param: 'abc' }).url).toBe(
      'https://mcp.supabase.com/mcp?project_ref=abc',
    )
  })
})

describe('a name the agents take', () => {
  it('turns what they refuse into dashes', () => {
    expect(integrationNameFix('Nango ChatAgent')).toBe('Nango-ChatAgent')
    expect(integrationNameFix('  my  db / prod! ')).toBe('my-db-prod')
    expect(integrationNameFix('-x')).toBe('x')
  })

  it('leaves a good name alone, and gives up on one with nothing left', () => {
    expect(integrationNameFix('linear')).toBeNull()
    expect(integrationNameFix('🙂')).toBeNull()
    expect(integrationNameFix('')).toBeNull()
  })
})

describe('the form', () => {
  it('says what is missing', () => {
    expect(formProblem('claude', EMPTY_INTEGRATION_FORM)).toBe('Give it a name.')
    expect(formProblem('claude', { ...EMPTY_INTEGRATION_FORM, name: 'has space' })).toMatch(
      /letters, digits/,
    )
    expect(formProblem('claude', { ...EMPTY_INTEGRATION_FORM, name: 'x' })).toMatch(/address/)
    expect(
      formProblem('codex', {
        ...EMPTY_INTEGRATION_FORM,
        name: 'x',
        transport: 'sse',
        url: 'https://a',
      }),
    ).toBe("Codex doesn't take the SSE transport.")
    expect(
      formProblem('claude', {
        ...EMPTY_INTEGRATION_FORM,
        name: 'x',
        url: 'https://a/mcp',
        auth: 'token',
      }),
    ).toBe('Paste the token.')
    expect(
      formProblem('claude', { ...EMPTY_INTEGRATION_FORM, name: 'x', transport: 'stdio' }),
    ).toMatch(/command/)
    expect(
      formProblem('claude', {
        ...EMPTY_INTEGRATION_FORM,
        name: 'x',
        url: 'https://a/mcp',
        auth: 'none',
        headers: [{ key: '', value: 'v' }],
      }),
    ).toMatch(/needs a name/)
    expect(transportsFor('codex')).toEqual(['http', 'stdio'])
    expect(transportsFor('claude')).toEqual(['http', 'sse', 'stdio'])
  })

  it('becomes the daemon’s shape, a token as the Authorization header', () => {
    const spec = specFromForm({
      ...EMPTY_INTEGRATION_FORM,
      name: 'linear',
      url: ' https://mcp.linear.app/mcp ',
      auth: 'token',
      token: 'abc',
      headers: [
        { key: 'X-Team', value: 't1' },
        { key: '', value: 'dropped' },
      ],
    })
    expect(spec).toEqual({
      transport: 'http',
      url: 'https://mcp.linear.app/mcp',
      headers: { 'X-Team': 't1', Authorization: 'Bearer abc' },
      args: [],
      env: {},
    })
    const local = specFromForm({
      ...EMPTY_INTEGRATION_FORM,
      name: 'pg',
      transport: 'stdio',
      command: 'npx',
      args: '-y "@acme/mcp server" --flag=\'a b\'',
      env: [{ key: 'TOKEN', value: 's' }],
    })
    expect(local).toEqual({
      transport: 'stdio',
      command: 'npx',
      args: ['-y', '@acme/mcp server', '--flag=a b'],
      headers: {},
      env: { TOKEN: 's' },
    })
  })

  it('splits arguments as a shell would', () => {
    expect(splitArgs('')).toEqual([])
    expect(splitArgs('  a   b ')).toEqual(['a', 'b'])
    expect(splitArgs('a "" b')).toEqual(['a', '', 'b'])
    expect(splitArgs("--dsn 'postgres://u:p w@h/db'")).toEqual(['--dsn', 'postgres://u:p w@h/db'])
  })
})

describe('pasted JSON', () => {
  it('reads a config file, a map, or one server in either agent’s spelling', () => {
    const file = parseIntegrationJson(
      JSON.stringify({
        mcpServers: {
          linear: { type: 'http', url: 'https://mcp.linear.app/mcp', headers: { A: '1' } },
          fs: { command: 'npx', args: ['-y', 'fs'], env: { K: 'v' } },
          old: { type: 'sse', url: 'https://x/sse' },
        },
      }),
    )
    expect(file).toEqual({
      entries: [
        {
          name: 'linear',
          spec: {
            transport: 'http',
            url: 'https://mcp.linear.app/mcp',
            headers: { A: '1' },
            args: [],
            env: {},
          },
        },
        {
          name: 'fs',
          spec: {
            transport: 'stdio',
            command: 'npx',
            args: ['-y', 'fs'],
            headers: {},
            env: { K: 'v' },
          },
        },
        {
          name: 'old',
          spec: { transport: 'sse', url: 'https://x/sse', headers: {}, args: [], env: {} },
        },
      ],
    })
    const codex = parseIntegrationJson(
      '{"figma": {"url": "https://mcp.figma.com/mcp", "http_headers": {"X": "1"}}}',
    )
    expect(codex).toEqual({
      entries: [
        {
          name: 'figma',
          spec: {
            transport: 'http',
            url: 'https://mcp.figma.com/mcp',
            headers: { X: '1' },
            args: [],
            env: {},
          },
        },
      ],
    })
    expect(parseIntegrationJson('{"url": "https://a/mcp"}')).toEqual({
      error: 'This is one server: give it a name above.',
    })
    expect(parseIntegrationJson('{"url": "https://a/mcp"}', 'mine')).toEqual({
      entries: [
        {
          name: 'mine',
          spec: { transport: 'http', url: 'https://a/mcp', headers: {}, args: [], env: {} },
        },
      ],
    })
    expect(parseIntegrationJson('{"x": {"nothing": true}}')).toEqual({
      error: '"x" has neither a url nor a command.',
    })
    expect(parseIntegrationJson('{}')).toEqual({ error: 'No servers in there.' })
    expect('error' in parseIntegrationJson('{ not json')).toBe(true)
    expect('error' in parseIntegrationJson('[1]')).toBe(true)
  })
})

describe('the list', () => {
  it('offers personal and the accounts that bind the agent', () => {
    const profiles: AccountProfile[] = [
      { name: 'bookr', providers: { claude: { configDir: '~/.claude-bookr' }, codex: {} } },
      { name: 'mdlbeast', providers: { claude: {} } },
      { name: 'Voxa', providers: { grok: {} } },
    ]
    expect(integrationAccounts(profiles, 'claude')).toEqual(['personal', 'bookr', 'mdlbeast'])
    expect(integrationAccounts(profiles, 'codex')).toEqual(['personal', 'bookr'])
    expect(integrationAccounts([], 'codex')).toEqual(['personal'])
  })

  it('describes each row and its badge', () => {
    expect(integrationDetail(item({ tools: tools(31) }))).toBe('Remote · 31 tools')
    expect(integrationDetail(item({ tools: tools(1) }))).toBe('Remote · 1 tool')
    expect(integrationDetail(item({ tools: tools(31), enabled: false }))).toBe('Remote')
    expect(integrationDetail(item({ transport: 'sse' }))).toBe('Remote (SSE)')
    expect(integrationDetail(item({ transport: 'stdio', tools: tools(6) }))).toBe(
      'Local command · 6 tools',
    )
    expect(integrationStatusLabel(item({ status: 'connected' }))).toEqual({
      label: 'Connected',
      tone: 'ok',
    })
    expect(integrationStatusLabel(item({ status: 'needs_login' }))?.label).toBe('Sign in needed')
    expect(integrationStatusLabel(item({ status: 'failed' }))?.tone).toBe('bad')
    expect(integrationStatusLabel(item({ status: 'unknown' }))).toBeNull()
    expect(integrationStatusLabel(item({ status: 'connected', enabled: false }))?.label).toBe('Off')
    expect(integrationCanLogin(item({ status: 'needs_login' }))).toBe(true)
    expect(integrationCanLogin(item({ status: 'unknown' }))).toBe(true)
    expect(integrationCanLogin(item({ status: 'connected' }))).toBe(false)
    expect(integrationCanLogin(item({ transport: 'stdio', status: 'unknown' }))).toBe(false)
    expect(integrationMark({ name: 'github' })).toBe('GH')
    expect(integrationMark({ name: 'my-server' })).toBe(integrationMark({ name: 'my-server' }))
    expect(integrationMark({ name: 'tablepro' }).length).toBeLessThanOrEqual(2)
  })
})

describe('an edit', () => {
  const local = item({
    transport: 'stdio',
    url: undefined,
    command: 'npx',
    args: [
      { value: '-y', hidden: false },
      { value: '--dsn', hidden: false },
      { value: '••••', hidden: true },
    ],
    env: ['A', 'B'],
  })

  it('that changes nothing is nothing', () => {
    expect(editOf(local, draftOf(local))).toBeNull()
    expect(editOf(item({ headers: ['X'] }), draftOf(item({ headers: ['X'] })))).toBeNull()
    expect(draftProblem(local, draftOf(local))).toBeNull()
  })

  it('never sends what is masked, and keeps it by its place', () => {
    const draft = draftOf(local)
    expect(JSON.stringify(draft.args.map((arg) => arg.value))).not.toContain('•')
    draft.args = [...draft.args.slice(1), { hidden: false, was: '', value: '--x' }]
    expect(editOf(local, draft)).toEqual({ args: [{ keep: 1 }, { keep: 2 }, { value: '--x' }] })
    const replaced = draftOf(local)
    replaced.args[2] = { ...replaced.args[2], value: 'new' } as (typeof replaced.args)[number]
    replaced.args.push({ hidden: false, was: '', value: '' })
    expect(editOf(local, replaced)).toEqual({ args: [{ keep: 0 }, { keep: 1 }, { value: 'new' }] })
    const url = item({ url: { value: 'https://h/mcp?key=••••', hidden: true } })
    expect(draftOf(url).url).toBe('')
    expect(draftProblem(url, draftOf(url))).toBeNull()
    expect(editOf(url, draftOf(url))).toBeNull()
  })

  it('keeps a value left blank, and drops a row taken out', () => {
    const draft = draftOf(local)
    draft.env = [
      { name: 'B', kept: true, value: '' },
      { name: ' C ', kept: false, value: 'c' },
      { name: '', kept: false, value: '' },
    ]
    expect(editOf(local, draft)).toEqual({ env: [{ name: 'B' }, { name: 'C', value: 'c' }] })
    expect(editOf(local, { ...draft, env: [] })).toEqual({ env: [] })
  })

  it('says what is missing', () => {
    const draft = draftOf(local)
    const row = (name: string, value: string, kept = false) => ({ name, value, kept })
    expect(draftProblem(local, { ...draft, command: ' ' })).toMatch(/command/)
    expect(draftProblem(local, { ...draft, env: [row('C', '')] })).toBe('Give C a value.')
    expect(draftProblem(local, { ...draft, env: [row('', 'x')] })).toMatch(/needs a name/)
    expect(draftProblem(local, { ...draft, env: [row('A', '', true), row('A', 'x')] })).toMatch(
      /twice/,
    )
    expect(draftProblem(item({}), { ...draftOf(item({})), url: 'ftp://x' })).toMatch(/address/)
    expect(draftProblem(item({}), { ...draftOf(item({})), url: '' })).toMatch(/address/)
  })
})

it('signs in to Slack as the client Slack has for Claude, and not from Codex', () => {
  const slack = preset('slack')
  expect(agentTakesPreset('codex', slack)).toBe(false)
  expect(specFromForm(formFromPreset(slack)).client).toEqual({
    clientId: '1601185624273.8899143856786',
    callbackPort: 3118,
  })
  expect(specFromForm(formFromPreset(preset('linear'))).client).toBeUndefined()
})

describe('the groups', () => {
  it('keep the account’s own apart from what it only gets elsewhere', () => {
    const items = [
      item({ scope: 'connector', name: 'claude.ai Box', status: 'needs_login' }),
      item({ scope: 'connector', name: 'claude.ai Docs', status: 'connected' }),
      item({ scope: 'project', id: 'p' }),
      item({}),
    ]
    expect(groupIntegrations(items).map((group) => group.scope)).toEqual([
      'account',
      'project',
      'connector',
    ])
    expect(groupIntegrations(items)[2]?.items[0]?.name).toBe('claude.ai Docs')
    expect(integrationDetail(item({ scope: 'connector' }))).toBe('Connector')
    expect(integrationCanLogin(item({ scope: 'project', status: 'needs_login' }))).toBe(false)
  })
})

describe('the brand', () => {
  const brand = (over: Partial<Integration>) =>
    integrationBrand(item({ url: undefined, ...over }))?.id
  const url = (value: string) => ({ name: 'mine', url: { value, hidden: false } })
  const run = (...args: string[]) => ({
    name: 'mine',
    transport: 'stdio' as const,
    command: 'npx',
    args: args.map((value) => ({ value, hidden: false })),
  })

  it('is told by the server reached or the package run, whatever the name', () => {
    expect(brand({ ...url('https://mcp.linear.app/mcp'), name: 'linear-bookr' })).toBe('linear')
    expect(brand({ ...url('https://mcp.linear.app/mcp'), name: 'figma' })).toBe('linear')
    expect(brand(url('https://mcp.eu.sentry.dev/mcp?key=••••'))).toBe('sentry')
    expect(brand(url('https://notlinear.app/mcp'))).toBeUndefined()
    expect(brand(url('https://linear.app.evil.dev/mcp'))).toBeUndefined()
    expect(brand(run('-y', 'mcp-remote', 'https://mcp.notion.com/mcp'))).toBe('notion')
    expect(brand(run('-y', '@playwright/mcp@latest'))).toBe('playwright')
    expect(brand(run('-y', '@upstash/context7-mcp'))).toBe('context7')
    expect(brand(run('freecad-mcp'))).toBe('freecad')
  })

  it('is told by a name of its own, and by how a connector is called', () => {
    expect(brand({ name: 'Sentry' })).toBe('sentry')
    expect(brand({ name: 'plugin:figma:figma' })).toBe('figma')
    expect(brand({ name: 'claude.ai MongoDB Atlas' })).toBe('mongodb')
    expect(brand({ name: 'claude.ai Claude Docs' })).toBe('claude')
    expect(brand({ name: 'claude.ai Atlassian' })).toBe('atlassian')
    expect(brand({ name: 'claude.ai Bookr pg' })).toBeUndefined()
    expect(brand({ name: 'box office' })).toBeUndefined()
  })

  it('finds the app a local server is part of', () => {
    const app = (command: string, ...args: string[]) =>
      integrationApp(item({ ...run(...args), command }))
    expect(app('/Applications/TablePro.app/Contents/MacOS/tablepro-mcp')).toBe(
      '/Applications/TablePro.app',
    )
    expect(app('node', '/Applications/A B.app/Contents/x.js')).toBe('/Applications/A B.app')
    expect(app('/A.app/Contents/Helpers/B.app/Contents/MacOS/b')).toBe('/A.app')
    expect(app('npx', 'x.app/y')).toBeUndefined()
  })
})
