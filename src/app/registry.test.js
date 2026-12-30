import test from 'node:test'
import assert from 'node:assert/strict'
import { actionFor, drawPane, onAction, onPane, onRefused, onStart, pane, refused, startAll } from './registry.js'
import { change, state } from './state.js'

test('two cards cannot take the same place, and a wrong place has a name', () => {
  const draw = () => {}
  onPane('mail.list', draw)
  assert.equal(pane('mail.list'), draw)
  assert.throws(() => onPane('mail.list', draw), /mail.list is taken/)
  assert.throws(() => onPane('mail', draw), /no pane mail/)
  onAction('star', draw)
  assert.deepEqual(actionFor('star'), { run: draw, keep: false })
  assert.throws(() => onAction('star', draw), /star is taken/)
})

test('the pane of one folder goes before the general one, gives way when it draws nothing, and never answers a search', () => {
  let own = 'the drafts'
  onPane('mail.page', () => 'any letter')
  onPane('mail.page:Drafts', () => own)
  const drawn = (folder, query = '') => drawPane('mail.page', { folder, query })
  assert.deepEqual([drawn('Drafts'), drawn('Inbox'), drawn('Drafts', 'tea')], ['the drafts', 'any letter', 'any letter'])
  own = null
  assert.equal(drawn('Drafts'), 'any letter')
  onPane('contacts.page:all', () => null)
  assert.equal(drawPane('contacts.page', { folder: 'all', query: '' }), undefined)
  assert.throws(() => onPane('mail.pages:Drafts', () => {}), /no pane/)
  assert.throws(() => onPane('mail.page:Drafts', () => {}), /is taken/)
})

test('a card is given the port once', () => {
  const seen = []
  onStart(port => seen.push(port))
  startAll('the port')
  assert.deepEqual(seen, ['the port'])
})

test('only change changes the state', () => {
  change({ query: 'Kyoto' })
  assert.equal(state.query, 'Kyoto')
  assert.throws(() => { state.query = '' }, TypeError)
  assert.throws(() => change({ querry: '' }), /no querry/)
})

test('every card gets the port, and a refusal that no card shows stays with the caller', () => {
  const port = {}, got = []
  onStart(p => got.push(p))
  onStart(p => got.push(p))
  startAll(port)
  assert.deepEqual(got.map(p => p === port), [true, true])
  assert.equal(refused({ type: 'signedOut' }), false)
  onRefused(({ type }) => type === 'signedOut')
  assert.equal(refused({ type: 'signedOut' }), true)
  assert.equal(refused({ type: 'limit' }), false)
  assert.throws(() => onRefused(() => true), /onRefused is taken/)
  assert.equal(refused({ type: 'limit' }), false)
})
