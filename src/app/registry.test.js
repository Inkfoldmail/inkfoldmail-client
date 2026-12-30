import test from 'node:test'
import assert from 'node:assert/strict'
import { actionFor, onAction, onPane, onRefused, onStart, pane, refused, startAll } from './registry.js'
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
