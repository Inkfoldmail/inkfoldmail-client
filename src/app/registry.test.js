import test from 'node:test'
import assert from 'node:assert/strict'
import { actionFor, onAction, onPane, onStart, pane, startAll } from './registry.js'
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

test('every card gets the port that the client was started with, once', () => {
  const port = {}, given = []
  onStart(p => given.push(['one', p]))
  onStart(p => given.push(['two', p]))
  assert.deepEqual(given, [])
  startAll(port)
  assert.deepEqual(given.map(([card]) => card), ['one', 'two'])
  assert.ok(given.every(([, p]) => p === port))
})
