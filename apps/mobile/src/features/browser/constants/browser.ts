//Type
import type { BrowserConfig } from '../types'

export const BROWSER: BrowserConfig = {
  off: 'The Browser tab is off. Turn it on in the desktop app’s Settings, under Browser.',
  empty: 'Open a page on the computer: a dev server running there, or any address.',
  open: {
    new: 'New tab',
    close: 'Close this tab',
    back: 'Back',
    forward: 'Forward',
    reload: 'Reload',
    stop: 'Stop loading',
  },
  address: { label: 'Address', placeholder: 'Type a port or an address' },
  ports: {
    title: 'On the computer',
    none: 'Nothing is listening right now. Start a dev server and it shows up here.',
    localhost: 'localhost:',
  },
  type: {
    toggle: 'Type into the page',
    placeholder: 'Type into the page',
    send: 'Send the text',
    keys: [
      { key: 'Enter', label: '⏎', hint: 'Enter' },
      { key: 'Backspace', label: '⌫', hint: 'Backspace' },
      { key: 'Tab', label: '⇥', hint: 'Tab' },
      { key: 'ArrowUp', label: '↑', hint: 'Up' },
      { key: 'ArrowDown', label: '↓', hint: 'Down' },
      { key: 'ArrowLeft', label: '←', hint: 'Left' },
      { key: 'ArrowRight', label: '→', hint: 'Right' },
      { key: 'Escape', label: 'esc', hint: 'Escape' },
    ],
  },
  retry: 'Try again',
  phoneUpTo: 767,
  sharpest: 2,
  settleMs: 200,
  portsEveryMs: 5000,
}
