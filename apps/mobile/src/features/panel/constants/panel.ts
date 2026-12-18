//Type
import type { PanelConfig } from '../types'

export const PANEL: PanelConfig = {
  views: [
    { id: 'files', label: 'Files', icon: 'folder' },
    { id: 'skills', label: 'Skills', icon: 'sparkles' },
    { id: 'git', label: 'Git', icon: 'git' },
    { id: 'review', label: 'Code review', icon: 'pull' },
    { id: 'terminal', label: 'Terminal', icon: 'terminal' },
    { id: 'browser', label: 'Browser', icon: 'globe' },
  ],
  initial: 'files',
  close: 'Close the panel',
}
