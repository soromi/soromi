//Type
import type { SkillsConfig } from '../types'

export const SKILLS: SkillsConfig = {
  prefix: '/',
  kinds: {
    command: 'Command',
    skill: 'Skill',
  },
  scopes: {
    user: 'Yours',
    project: 'Project',
  },
  copy: {
    empty: 'This session has no commands or skills.',
  },
  trash: {
    hint: 'Long press to move it to the Trash.',
    title: { command: 'Move command to Trash?', skill: 'Move skill to Trash?' },
    reach: {
      project: 'It is part of this project, so every session here loses it.',
      user: 'It is one of your own, kept with the account, so every project it works in loses it.',
    },
    restore: 'You can restore it from the computer’s Trash.',
    cancel: 'Cancel',
    confirm: 'Move to Trash',
  },
}
