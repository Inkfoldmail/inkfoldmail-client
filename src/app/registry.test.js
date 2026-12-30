import test from 'node:test'
import assert from 'node:assert/strict'
import { actionFor, onAction, onPane, pane } from './registry.js'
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
