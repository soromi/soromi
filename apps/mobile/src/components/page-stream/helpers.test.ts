import { expect, test } from 'vitest'

import { drawCall, parseStreamMessage } from './helpers'

test('a picture crosses over as a call, its data intact', () => {
  expect(drawCall(3, 'AB+/=', 400, 800)).toBe(
    'window.__stream&&window.__stream.draw(3,"AB+/=",400,800);true;',
  )
})

test('what the page says is read', () => {
  expect(parseStreamMessage('{"type":"drawn","seq":4}')).toEqual({ type: 'drawn', seq: 4 })
  expect(parseStreamMessage('{"type":"tap","x":1,"y":2}')).toEqual({ type: 'tap', x: 1, y: 2 })
  expect(parseStreamMessage('{"type":"wheel","x":1,"y":2,"dx":0,"dy":30}')).toEqual({
    type: 'wheel',
    x: 1,
    y: 2,
    dx: 0,
    dy: 30,
  })
  expect(parseStreamMessage('{"type":"size","width":400,"height":700,"scale":2.5}')).toEqual({
    type: 'size',
    width: 400,
    height: 700,
    scale: 2.5,
  })
})

test('anything else is not', () => {
  expect(parseStreamMessage('nonsense')).toBeNull()
  expect(parseStreamMessage('null')).toBeNull()
  expect(parseStreamMessage('{"type":"tap","x":"1","y":2}')).toBeNull()
  expect(parseStreamMessage('{"type":"other"}')).toBeNull()
})
