import { describe, expect, it } from 'vitest'

//Types
import type { ClientMessage } from '@soromi/protocol'

import { holdForLater } from './send-queue'

function held(...messages: ClientMessage[]): ClientMessage[] {
  const queue: ClientMessage[] = []
  for (const message of messages) holdForLater(queue, message)
  return queue
}

describe('what is kept for when the link is up', () => {
  it('keeps a request', () => {
    expect(held({ type: 'list-workspaces' })).toEqual([{ type: 'list-workspaces' }])
  })

  it('lets go of what was typed, and of a check of the link', () => {
    expect(
      held({ type: 'input', session: 's1', data: 'ls\r' }, { type: 'ping', nonce: 1 }),
    ).toEqual([])
  })

  it('keeps only the latest size of a terminal, where the first one stood', () => {
    expect(
      held(
        { type: 'resize', session: 's1', cols: 80, rows: 24 },
        { type: 'resize', session: 's2', cols: 90, rows: 30 },
        { type: 'attach', session: 's2' },
        { type: 'resize', session: 's1', cols: 100, rows: 40 },
      ),
    ).toEqual([
      { type: 'resize', session: 's1', cols: 100, rows: 40 },
      { type: 'resize', session: 's2', cols: 90, rows: 30 },
      { type: 'attach', session: 's2' },
    ])
  })

  it('takes a size claimed after an attach as a new one', () => {
    expect(
      held(
        { type: 'resize', session: 's1', cols: 80, rows: 24 },
        { type: 'attach', session: 's1' },
        { type: 'resize', session: 's1', cols: 100, rows: 40 },
      ),
    ).toEqual([
      { type: 'resize', session: 's1', cols: 80, rows: 24 },
      { type: 'attach', session: 's1' },
      { type: 'resize', session: 's1', cols: 100, rows: 40 },
    ])
  })
})
