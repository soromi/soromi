//Type
import type { UsageConfig } from '../types'

export const USAGE: UsageConfig = {
  title: 'Usage',
  scopes: [
    { id: 'workspace', label: 'This workspace' },
    { id: 'all', label: 'All accounts' },
  ],
  loading: 'Reading usage…',
  offline: 'Not connected to the computer. Usage shows once it is.',
  empty: 'No usage to show yet. It shows for accounts that are signed in.',
  again: { label: 'Read again', busy: 'Reading…' },
  line: { hint: 'Shows each window, when it resets, and the other accounts' },
}
