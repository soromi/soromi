//Utils
import { INTEGRATION_CATALOG } from './catalog'

//Types
import type { Integration } from '@soromi/protocol'

/** What a tile shows for an integration it knows: its mark's id, and the colours it is drawn in. */
export interface IntegrationBrand {
  id: string
  mark: string
  color: string
  fg: string
}

/** What tells an integration's brand; a name alone will do. */
export type BrandHints = Pick<Integration, 'name'> &
  Partial<Pick<Integration, 'scope' | 'url' | 'command' | 'args'>>

/** The brands not in the catalog: claude.ai's connectors, mostly. */
const OTHERS: (IntegrationBrand & { names: string[] })[] = [
  { id: 'gmail', names: ['gmail'], mark: 'G', color: '#f3f3f1', fg: '#ea4335' },
  { id: 'googledrive', names: ['google drive'], mark: 'D', color: '#f3f3f1', fg: '#4285f4' },
  { id: 'googlecalendar', names: ['google calendar'], mark: 'C', color: '#f3f3f1', fg: '#4285f4' },
  { id: 'googledocs', names: ['google docs'], mark: 'D', color: '#f3f3f1', fg: '#4285f4' },
  { id: 'googlesheets', names: ['google sheets'], mark: 'S', color: '#f3f3f1', fg: '#34a853' },
  { id: 'googleslides', names: ['google slides'], mark: 'S', color: '#f3f3f1', fg: '#e8a600' },
  { id: 'asana', names: ['asana'], mark: 'A', color: '#3a2022', fg: '#f06a6a' },
  {
    id: 'atlassian',
    names: ['atlassian', 'jira', 'confluence'],
    mark: 'A',
    color: '#1868db',
    fg: '#ffffff',
  },
  { id: 'box', names: ['box'], mark: 'B', color: '#0061d5', fg: '#ffffff' },
  {
    id: 'mongodb',
    names: ['mongodb', 'mongodb atlas'],
    mark: 'M',
    color: '#16301f',
    fg: '#47a248',
  },
  { id: 'hubspot', names: ['hubspot'], mark: 'H', color: '#3a241b', fg: '#ff7a59' },
  { id: 'intercom', names: ['intercom'], mark: 'I', color: '#1f2a2c', fg: '#6afdef' },
  { id: 'xero', names: ['xero'], mark: 'X', color: '#f3f3f1', fg: '#13b5ea' },
  { id: 'godaddy', names: ['godaddy'], mark: 'G', color: '#f3f3f1', fg: '#00838c' },
  { id: 'freecad', names: ['freecad'], mark: 'F', color: '#1d2a3a', fg: '#418fde' },
  { id: 'claude', names: ['claude'], mark: 'C', color: '#33221b', fg: '#d97757' },
]

const BRANDS: (IntegrationBrand & { names: string[] })[] = [
  ...INTEGRATION_CATALOG.map(({ id, name, mark, color, fg }) => ({
    id,
    mark,
    color,
    fg,
    names: [id, name.toLowerCase()],
  })),
  ...OTHERS,
]

/** The packages servers are run from, by what their name has in it. */
const PACKAGES: [RegExp, string][] = [
  [/^@playwright\/mcp(@|$)/, 'playwright'],
  [/^@upstash\/context7-mcp(@|$)/, 'context7'],
  [/^(@bytebase\/dbhub|@modelcontextprotocol\/server-postgres)(@|$)/, 'database'],
  [/^(figma-developer-mcp|@figma\/.*mcp.*)(@|$)/, 'figma'],
  [/^@modelcontextprotocol\/server-github(@|$)/, 'github'],
  [/^@notionhq\/notion-mcp-server(@|$)/, 'notion'],
  [/^@supabase\/mcp-server/, 'supabase'],
  [/^@stripe\/mcp(@|$)/, 'stripe'],
  [/^@sentry\/mcp-server(@|$)/, 'sentry'],
  [/^freecad-mcp(@|$)/, 'freecad'],
  [/^@mobilenext\/mobile-mcp(@|$)/, 'mobile-mcp'],
  [/(^|[\\/])revyl(\.exe)?$/, 'revyl'],
]

/**
 * The brand an integration is of, so it wears the right mark whatever it was named: by the server
 * it reaches (also through a bridge, in its arguments), the package it is run from, or its name. A
 * name counts when it is the brand's own, or for a claude.ai connector, starts with it.
 */
export function integrationBrand(hints: BrandHints): IntegrationBrand | undefined {
  const byId = (id: string | undefined) => BRANDS.find((brand) => brand.id === id)
  const words = [hints.command ?? '', ...(hints.args ?? []).map((arg) => arg.value)]
  const reached = [hints.url?.value ?? '', ...words].map(presetAt).find(Boolean)
  if (reached) return byId(reached)
  const run = PACKAGES.find(([name]) => words.some((word) => name.test(word)))
  if (run) return byId(run[1])

  const connector = hints.name.startsWith('claude.ai ')
  const name = hints.name
    .toLowerCase()
    .replace(/^claude\.ai /, '')
    .replace(/^plugin:.*:/, '')
    .trim()
  const named = BRANDS.find((brand) => brand.names.includes(name))
  if (named || !connector) return named
  return BRANDS.find((brand) => brand.names.some((own) => name.startsWith(`${own} `)))
}

/** The preset whose server an address is of, or of a host beside it (`mcp.eu.sentry.dev`). */
function presetAt(address: string): string | undefined {
  if (!/^https?:\/\//.test(address)) return undefined
  const host = hostOf(address)
  if (!host) return undefined
  return INTEGRATION_CATALOG.find((preset) => {
    const own = preset.url && hostOf(preset.url)
    if (!own) return false
    const domain = own.split('.').slice(-2).join('.')
    return host === domain || host.endsWith(`.${domain}`)
  })?.id
}

function hostOf(address: string): string | null {
  try {
    return new URL(address).hostname
  } catch {
    return null
  }
}

/** The Mac app a local server is part of (`/Applications/X.app`), whose icon is then its own. */
export function integrationApp(hints: BrandHints): string | undefined {
  for (const word of [hints.command ?? '', ...(hints.args ?? []).map((arg) => arg.value)]) {
    const app = /^(\/.+?\.app)\//.exec(word)?.[1]
    if (app) return app
  }
  return undefined
}
