import { expect, test } from 'vitest'

import { BLANK_PAGE, browserTabLabel, completeAddress } from './address'

test('a port is on this computer', () => {
  expect(completeAddress('3000')).toBe('http://localhost:3000')
  expect(completeAddress(':5173')).toBe('http://localhost:5173')
  expect(completeAddress(' localhost:3000/app ')).toBe('http://localhost:3000/app')
})

test('a machine nearby is plain http and anything else https', () => {
  expect(completeAddress('192.168.1.8:8080')).toBe('http://192.168.1.8:8080')
  expect(completeAddress('127.0.0.1')).toBe('http://127.0.0.1')
  expect(completeAddress('172.20.0.1')).toBe('http://172.20.0.1')
  expect(completeAddress('app.localhost:3000')).toBe('http://app.localhost:3000')
  expect(completeAddress('nas.local')).toBe('http://nas.local')
  expect(completeAddress('myserver:9000/x')).toBe('http://myserver:9000/x')
  expect(completeAddress('[::1]:3000')).toBe('http://[::1]:3000')
  expect(completeAddress('example.com')).toBe('https://example.com')
  expect(completeAddress('8.8.8.8')).toBe('https://8.8.8.8')
  expect(completeAddress('example.com:8443/a?b=1')).toBe('https://example.com:8443/a?b=1')
})

test('a full address stays as typed, and nothing is a blank page', () => {
  expect(completeAddress('http://example.com')).toBe('http://example.com')
  expect(completeAddress('HTTPS://a.test/b')).toBe('HTTPS://a.test/b')
  expect(completeAddress('')).toBe(BLANK_PAGE)
})

test('only the web can be opened', () => {
  expect(completeAddress('file:///etc/passwd')).toBeNull()
  expect(completeAddress('chrome://settings')).toBeNull()
  expect(completeAddress('javascript:alert(1)')).toBeNull()
  expect(completeAddress('about:config')).toBeNull()
  expect(completeAddress('two words')).toBeNull()
})

test('a tab is called by its title, or else its host', () => {
  expect(browserTabLabel({ title: 'App', url: 'http://localhost:3000/' })).toBe('App')
  expect(browserTabLabel({ title: '', url: 'http://localhost:3000/x' })).toBe('localhost:3000')
  expect(browserTabLabel({ title: '', url: BLANK_PAGE })).toBe('New tab')
})
