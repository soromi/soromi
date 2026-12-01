import { expect, test } from 'vitest'

import { WORKSPACE_COLORS, isWorkspaceColor, tint, workspaceColor } from './color'

test('a chosen color is shown as it is kept, and a broken one is passed over', () => {
  expect(workspaceColor('Bookr', '#6B93D6')).toBe('#6b93d6')
  expect(workspaceColor('Bookr', 'blue')).toBe(workspaceColor('Bookr'))
  expect(workspaceColor('Bookr', '')).toBe(workspaceColor('Bookr'))
  expect(workspaceColor('Bookr', null)).toBe(workspaceColor('Bookr'))
})

test('a workspace with no color gets the same preset every time, never grey', () => {
  const presets = WORKSPACE_COLORS.map((c) => c.hex)
  for (const name of ['Bookr', 'Solymar Platform', 'Nofomo', 'Voxa', 'Kura', '']) {
    const color = workspaceColor(name)
    expect(presets).toContain(color)
    expect(color).not.toBe('#9a9a9e')
    expect(workspaceColor(name)).toBe(color)
  }
})

test('a color is six hex digits behind a hash', () => {
  expect(isWorkspaceColor('#3ecf8e')).toBe(true)
  expect(isWorkspaceColor('#3ECF8E')).toBe(true)
  expect(isWorkspaceColor('#fff')).toBe(false)
  expect(isWorkspaceColor('3ecf8e')).toBe(false)
  expect(isWorkspaceColor(undefined)).toBe(false)
  expect(tint('#3ecf8e', 12)).toBe('color-mix(in srgb, #3ecf8e 12%, transparent)')
})
