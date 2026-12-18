//Types
import type {
  Integration,
  IntegrationSpec,
  Requirement,
  RequirementInstall,
  RequirementStep,
} from '@soromi/protocol'
import type { IntegrationPreset } from './catalog'

/** The requirement behind each program a local server is run with. */
const PROGRAMS: Record<string, string> = {
  npx: 'node',
  node: 'node',
  npm: 'node',
  uvx: 'uv',
  uv: 'uv',
  docker: 'docker',
  revyl: 'revyl',
}

/** A program's own name, wherever it is and on whatever system: `npx` for `C:\\bin\\npx.cmd`. */
const programName = (command: string) =>
  (command.split(/[\\/]/).pop() ?? command).replace(/\.(exe|cmd|bat)$/i, '').toLowerCase()

/** What an integration needs on the machine, by id: what its preset says, or what its command runs
 * with. A remote one needs nothing. */
export function requirementsOf(
  preset: Pick<IntegrationPreset, 'requires' | 'transport' | 'command'> | undefined,
  items: Pick<Integration, 'transport' | 'command'>[] = [],
): string[] {
  const commands = [preset, ...items].flatMap((one) =>
    one?.transport === 'stdio' && one.command ? [PROGRAMS[programName(one.command)]] : [],
  )
  return [...new Set([...(preset?.requires ?? []), ...commands].filter((id) => id !== undefined))]
}

/** The spec with its program as it is found on this machine: by name, or where it is when it is
 * not on the path. */
export function specOnMachine(spec: IntegrationSpec, requirements: Requirement[]): IntegrationSpec {
  const found = requirements.find(
    (one) => one.command !== undefined && one.program === spec.command,
  )
  return found?.command ? { ...spec, command: found.command } : spec
}

/** Those of the ids that there is any of to have on this system; one not heard of yet may be. */
export function applicable(ids: string[], known: Record<string, Requirement>): string[] {
  return ids.filter((id) => known[id]?.applies !== false)
}

/** The requirements that are not there, of those for this system. One not heard of yet is not among
 * them. */
export function missingRequirements(
  ids: string[],
  known: Record<string, Requirement>,
): Requirement[] {
  return ids.flatMap((id) => {
    const one = known[id]
    return one?.applies && one.command === undefined ? [one] : []
  })
}

/** Whether something is going on with a requirement, so nothing else can be asked of it. */
export function isRequirementBusy(step: RequirementStep | undefined): boolean {
  return step?.state === 'running' || step?.state === 'page'
}

/** The way to install offered first: one that can be run here, else one done from a page. */
export function firstWay(requirement: Requirement): RequirementInstall | undefined {
  return (
    requirement.installs.find((way) => way.command !== undefined && way.missing === undefined) ??
    requirement.installs.find((way) => way.page !== undefined) ??
    requirement.installs[0]
  )
}

/** How a requirement stands, in a few words. One that does not have to be there wants nothing. */
export function requirementLine(
  requirement: Requirement,
  optional = false,
): {
  label: string
  tone: 'ok' | 'warn' | 'off'
} {
  if (requirement.command === undefined) {
    return optional ? { label: 'Optional', tone: 'off' } : { label: 'Not installed', tone: 'warn' }
  }
  if (requirement.signsIn && requirement.signedIn === false) {
    return { label: 'Not signed in', tone: 'warn' }
  }
  if (requirement.signsIn && requirement.signedIn) return { label: 'Signed in', tone: 'ok' }
  return { label: 'Installed', tone: 'ok' }
}
