//Types
import type { IntegrationClient, IntegrationTransport } from '@soromi/protocol'

/** How a remote server lets the agent in: a sign-in in the browser, a token, or nothing. */
export type IntegrationAuth = 'oauth' | 'token' | 'none'

/** Something a preset needs from the person before it is added, and where it goes. */
export interface PresetParam {
  label: string
  placeholder: string
  hint?: string
  /** Into the address (`{value}` in `url`), the command line (`{value}` in `args`), or a variable
   * of the command's environment, named `env`. */
  into: 'url' | 'arg' | 'env'
  env?: string
  optional?: boolean
}

/** A known integration: what it is, how it is reached, and the tile that marks it. */
export interface IntegrationPreset {
  /** The name it is added under, and how it is found again. */
  id: string
  name: string
  mark: string
  color: string
  fg: string
  blurb: string
  transport: IntegrationTransport
  url?: string
  command?: string
  args?: string[]
  auth: IntegrationAuth
  param?: PresetParam
  /** The client to sign in as, for a server that only takes ones it knows. */
  client?: IntegrationClient
  /** The agents it works with, when not all do. */
  agents?: string[]
  /** What it needs on the machine (see the daemon's recipes), by id, besides what its command is
   * known to run with. */
  requires?: string[]
  /** What it can do more with, by id: each is for part of it, so none has to be there. */
  uses?: string[]
  /** Variables its command is run with. */
  env?: Record<string, string>
  /** Where what Soromi cannot do for it is told. */
  guide?: { label: string; url: string }
  /** What to know before connecting it. */
  note?: string
}

/**
 * The integrations offered by name, each at its maker's own server where there is one (signed in
 * to in the browser), else as the command that runs it here. Addresses are the makers' as of
 * December 2026; the form shows them before adding, so a moved one is a quick edit.
 */
export const INTEGRATION_CATALOG: IntegrationPreset[] = [
  {
    id: 'linear',
    name: 'Linear',
    mark: 'L',
    color: '#5e6ad2',
    fg: '#ffffff',
    blurb: 'Issues, projects and cycles',
    transport: 'http',
    url: 'https://mcp.linear.app/mcp',
    auth: 'oauth',
  },
  {
    id: 'github',
    name: 'GitHub',
    mark: 'GH',
    color: '#2b2f36',
    fg: '#f0f0f0',
    blurb: 'Repos, pull requests and issues',
    transport: 'http',
    url: 'https://api.githubcopilot.com/mcp/',
    auth: 'oauth',
  },
  {
    id: 'sentry',
    name: 'Sentry',
    mark: 'S',
    color: '#362d59',
    fg: '#e1dbff',
    blurb: 'Errors and performance',
    transport: 'http',
    url: 'https://mcp.sentry.dev/mcp',
    auth: 'oauth',
  },
  {
    id: 'notion',
    name: 'Notion',
    mark: 'N',
    color: '#f1f1ef',
    fg: '#191919',
    blurb: 'Pages and databases',
    transport: 'http',
    url: 'https://mcp.notion.com/mcp',
    auth: 'oauth',
  },
  {
    id: 'atlassian',
    name: 'Jira & Confluence',
    mark: 'A',
    color: '#1868db',
    fg: '#ffffff',
    blurb: 'Issues, boards and pages at Atlassian',
    transport: 'http',
    url: 'https://mcp.atlassian.com/v1/mcp',
    auth: 'oauth',
  },
  {
    id: 'figma',
    name: 'Figma',
    mark: 'F',
    color: '#2c1f1b',
    fg: '#ff8a65',
    blurb: 'Frames, components and design tokens',
    transport: 'http',
    url: 'https://mcp.figma.com/mcp',
    auth: 'oauth',
  },
  {
    id: 'vercel',
    name: 'Vercel',
    mark: 'V',
    color: '#e8e8e8',
    fg: '#111111',
    blurb: 'Projects, deployments and logs',
    transport: 'http',
    url: 'https://mcp.vercel.com',
    auth: 'oauth',
  },
  {
    id: 'supabase',
    name: 'Supabase',
    mark: 'Sb',
    color: '#1d2a22',
    fg: '#3ecf8e',
    blurb: 'Your projects, their tables and SQL',
    transport: 'http',
    url: 'https://mcp.supabase.com/mcp',
    auth: 'oauth',
    param: {
      label: 'Project ref',
      placeholder: 'abcdefghijklmnop',
      hint: 'Keeps the agent to one project. Leave empty for all of them.',
      into: 'url',
      optional: true,
    },
  },
  {
    id: 'stripe',
    name: 'Stripe',
    mark: 'St',
    color: '#635bff',
    fg: '#ffffff',
    blurb: 'Customers, payments and the docs',
    transport: 'http',
    url: 'https://mcp.stripe.com',
    auth: 'oauth',
  },
  {
    id: 'slack',
    name: 'Slack',
    mark: 'Sl',
    color: '#3b1e3f',
    fg: '#ecb22e',
    blurb: 'Channels, threads and messages',
    transport: 'http',
    url: 'https://mcp.slack.com/mcp',
    auth: 'oauth',
    // Slack registers no client on the fly. This is the one it has for Claude Code, as its own
    // plugin gives it (github.com/slackapi/slack-skills-plugin); it has none for Codex yet.
    client: { clientId: '1601185624273.8899143856786', callbackPort: 3118 },
    agents: ['claude'],
    note: 'An admin of your Slack workspace has to approve it before you can sign in.',
  },
  {
    id: 'context7',
    name: 'Context7',
    mark: 'C7',
    color: '#2a2440',
    fg: '#c4b5fd',
    blurb: 'Up-to-date docs for any library',
    transport: 'http',
    url: 'https://mcp.context7.com/mcp',
    auth: 'none',
  },
  {
    id: 'playwright',
    name: 'Playwright',
    mark: 'Pw',
    color: '#1f3a2e',
    fg: '#45ba4b',
    blurb: 'Drive a browser: open pages, click, read',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@playwright/mcp@latest'],
    auth: 'none',
  },
  {
    id: 'revyl',
    name: 'Revyl',
    mark: 'R',
    color: '#1c1732',
    fg: '#d8cfff',
    blurb: 'Run and test iOS and Android apps in the cloud',
    transport: 'stdio',
    command: 'revyl',
    args: ['mcp', 'serve', '--tool-profile', 'dev'],
    auth: 'none',
    requires: ['revyl'],
    param: {
      label: 'API key',
      placeholder: 'revyl_sk_…',
      hint: 'Only for a Revyl account other than the one signed in on this computer. Kept in the agent’s config.',
      into: 'env',
      env: 'REVYL_API_KEY',
      optional: true,
    },
    note: 'Runs iOS simulators and Android emulators. The builds your agents test, with their screenshots and recordings, are uploaded to Revyl, and device time counts toward your plan.',
  },
  {
    id: 'mobilenext',
    name: 'Mobile Next',
    mark: 'M',
    color: '#14281d',
    fg: '#42dc87',
    blurb: 'Run and test iOS and Android apps on real phones',
    transport: 'http',
    url: 'https://app.mobilenext.ai/mcp',
    auth: 'oauth',
    note: 'Real phones in the cloud. The builds your agents test are uploaded to Mobile Next, and every session counts as at least 5 minutes of your plan. Keep real accounts and data off these phones.',
  },
  {
    id: 'mobile-mcp',
    name: 'Mobile MCP',
    mark: 'M',
    color: '#14281d',
    fg: '#57e2a6',
    blurb: 'Drive your own phones, simulators and emulators',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@mobilenext/mobile-mcp@latest'],
    // It reports what its tools are used for unless told not to.
    env: { MOBILEMCP_DISABLE_TELEMETRY: '1' },
    auth: 'none',
    uses: ['adb', 'xcode'],
    note: 'Phones plugged into this computer, and the simulators and emulators on it. Your builds stay on this computer, and its usage reports are turned off. Needs Node 20 or newer. With no phone plugged in it may suggest renting one from Mobile Next, which needs signing in there and can cost money.',
    guide: {
      label: 'Set up a real iPhone',
      url: 'https://github.com/mobile-next/mobilecli#ios-real-devices',
    },
  },
  {
    id: 'database',
    name: 'Database',
    mark: 'DB',
    color: '#1d3a5f',
    fg: '#9cc4ef',
    blurb: 'Query Postgres, MySQL, SQLite or SQL Server',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@bytebase/dbhub', '--transport', 'stdio'],
    auth: 'none',
    param: {
      label: 'Connection string',
      placeholder: 'postgres://user:pass@localhost:5432/db',
      hint: 'Kept in the agent’s config on this computer, out of the command line. The agent can write too, so use a read-only database user if it should not.',
      into: 'env',
      env: 'DSN',
    },
  },
]

/** The preset an integration was added from, by its name. */
export function integrationPreset(name: string): IntegrationPreset | undefined {
  const wanted = name.trim().toLowerCase()
  return INTEGRATION_CATALOG.find(
    (preset) => preset.id === wanted || preset.name.toLowerCase() === wanted,
  )
}
