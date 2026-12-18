import { expect, test } from 'vitest'

import { integrationBrand } from './brand'
import { INTEGRATION_CATALOG, integrationPreset } from './catalog'
import { formFromPreset, formProblem, specFromForm } from './integrations'
import {
  applicable,
  firstWay,
  isRequirementBusy,
  missingRequirements,
  requirementLine,
  requirementsOf,
  specOnMachine,
} from './requirements'

import type { Requirement } from '@soromi/protocol'

const requirement = (extra: Partial<Requirement> = {}): Requirement => ({
  id: 'revyl',
  name: 'Revyl CLI',
  about: '',
  program: 'revyl',
  applies: true,
  installs: [],
  signsIn: true,
  docs: 'https://docs.revyl.com/install',
  ...extra,
})

test('every local integration of the catalog says what it needs; a remote one needs nothing', () => {
  for (const preset of INTEGRATION_CATALOG) {
    const needs = requirementsOf(preset)
    expect(needs.length > 0, preset.id).toBe(preset.transport === 'stdio')
  }
  expect(requirementsOf(integrationPreset('revyl'))).toEqual(['revyl'])
  expect(requirementsOf(integrationPreset('playwright'))).toEqual(['node'])
})

test('one of the person’s own needs what its command runs with, wherever that is', () => {
  const needs = (command: string) => requirementsOf(undefined, [{ transport: 'stdio', command }])
  expect(needs('/Users/sam/.local/bin/uvx')).toEqual(['uv'])
  expect(needs('C:\\Program Files\\nodejs\\npx.cmd')).toEqual(['node'])
  expect(needs('docker')).toEqual(['docker'])
  expect(needs('/opt/own/server')).toEqual([])
  expect(requirementsOf(undefined, [{ transport: 'http' }])).toEqual([])
})

test('it is told to run the program where it was found, when its name is not enough', () => {
  const preset = integrationPreset('revyl')
  if (!preset) throw new Error('no preset')
  const form = formFromPreset(preset)
  // The key is only for another account than the machine's.
  expect(formProblem('claude', form)).toBeNull()
  const spec = specFromForm(form)
  expect(spec.command).toBe('revyl')
  expect(spec.env).toEqual({})
  expect(specFromForm({ ...form, param: 'k' }).env).toEqual({ REVYL_API_KEY: 'k' })

  const aside = requirement({ command: '/Users/sam/.revyl/bin/revyl' })
  expect(specOnMachine(spec, [aside]).command).toBe('/Users/sam/.revyl/bin/revyl')
  expect(specOnMachine(spec, [requirement({ command: 'revyl' })]).command).toBe('revyl')
  expect(specOnMachine(spec, [requirement()])).toEqual(spec)
  expect(specOnMachine(spec, [requirement({ program: 'npx', command: '/x/npx' })])).toEqual(spec)
})

test('wherever it is run from, it wears its mark', () => {
  for (const command of ['revyl', '/Users/sam/.revyl/bin/revyl', 'C:\\bin\\revyl.exe']) {
    expect(integrationBrand({ name: 'phones', command })?.id).toBe('revyl')
  }
})

test('a service on real phones is known by its server, and needs nothing on the machine', () => {
  const preset = integrationPreset('Mobile Next')
  expect(preset?.auth).toBe('oauth')
  expect(requirementsOf(preset)).toEqual([])
  const url = { value: 'https://app.mobilenext.ai', hidden: false }
  expect(integrationBrand({ name: 'phones', url })?.id).toBe('mobilenext')
})

test('what is missing is what was looked for and not found', () => {
  expect(missingRequirements(['revyl'], {})).toEqual([])
  expect(missingRequirements(['revyl'], { revyl: requirement() })).toHaveLength(1)
  expect(missingRequirements(['revyl'], { revyl: requirement({ command: 'revyl' }) })).toEqual([])
})

test('the way offered first is one that can be run here', () => {
  const brew = { id: 'brew', label: 'Homebrew', command: 'brew install x' }
  const script = { id: 'script', label: 'Installer', command: 'curl x | sh' }
  const page = { id: 'page', label: 'x.com', page: 'https://x.com' }
  const ways = (...installs: Requirement['installs']) => firstWay(requirement({ installs }))?.id

  expect(ways(brew, script, page)).toBe('brew')
  expect(ways({ ...brew, missing: 'Homebrew' }, script)).toBe('script')
  expect(ways({ ...brew, missing: 'Homebrew' }, page)).toBe('page')
  expect(ways({ ...brew, missing: 'Homebrew' })).toBe('brew')
})

test('phones of the person’s own: only its runtime has to be there, and it reports nothing', () => {
  const preset = integrationPreset('Mobile MCP')
  if (!preset) throw new Error('no preset')
  expect(requirementsOf(preset)).toEqual(['node'])
  expect(preset.uses).toEqual(['adb', 'xcode'])
  expect(specFromForm(formFromPreset(preset)).env).toEqual({ MOBILEMCP_DISABLE_TELEMETRY: '1' })
  const args = ['-y', '@mobilenext/mobile-mcp@latest'].map((value) => ({ value, hidden: false }))
  expect(integrationBrand({ name: 'phones', command: 'npx', args })?.id).toBe('mobile-mcp')
})

test('what is for another system is neither shown nor missing, and what is optional wants nothing', () => {
  const xcode = requirement({ id: 'xcode', applies: false })
  expect(applicable(['adb', 'xcode'], { xcode })).toEqual(['adb'])
  expect(missingRequirements(['xcode'], { xcode })).toEqual([])
  expect(requirementLine(requirement(), true)).toEqual({ label: 'Optional', tone: 'off' })
  expect(requirementLine(requirement({ command: 'adb', signsIn: false }), true).label).toBe(
    'Installed',
  )
})

test('it says how it stands, and whether it is busy', () => {
  expect(requirementLine(requirement()).label).toBe('Not installed')
  expect(requirementLine(requirement({ command: 'x' })).label).toBe('Installed')
  expect(requirementLine(requirement({ command: 'x', signedIn: false })).tone).toBe('warn')
  expect(requirementLine(requirement({ command: 'x', signedIn: true })).label).toBe('Signed in')
  expect(isRequirementBusy({ state: 'running', action: 'install' })).toBe(true)
  expect(isRequirementBusy({ state: 'cancelled' })).toBe(false)
  expect(isRequirementBusy(undefined)).toBe(false)
})
