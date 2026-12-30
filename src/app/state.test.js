import test from 'node:test'
import assert from 'node:assert/strict'
import { change, forget, onForget, state, visit } from './state.js'

test('a card that throws while it forgets does not keep the next ones from it, and its error is reported afterwards', t => {
  const told = [], later = []
  t.mock.method(globalThis, 'queueMicrotask', run => later.push(run))
  let broken = true
  onForget(() => { if (broken) throw new Error('the first') })
  onForget(() => { told.push('second'); if (broken) throw new Error('the second') })
  onForget(() => { told.push('third') })
  change({ query: 'Kyoto' })
  forget()
  assert.deepEqual(told, ['second', 'third'])
  assert.equal(state.query, '')
  assert.equal(later.length, 1)
  assert.throws(later[0], /the first/)
  broken = false
})

test('forget drops everything but the looks, tells the cards, and marks older answers', () => {
  const looks = { platform: 'ios', day: '2026-04-08', friend: 'pip', dark: true, large: true, dense: true, handwriting: true, flights: false }
  const member = { view: 'contacts', folder: 'L3', query: 'Kyoto', detail: true, foldersOpen: true, me: { name: 'jamie', address: 'jamie@example.com' }, mailboxes: [{ id: 'm1' }], counts: { Inbox: 3 } }
  const before = { ...state }, mine = visit
  // A new member of the state has to be put on one side here, and `forget` drops it unless it is a look.
  for (const key of Object.keys(before)) if (!(key in looks)) member[key] ??= 'something of the member'
  change({ ...looks, ...member })
  let told = 0
  onForget(() => { told++ })
  forget()
  assert.deepEqual({ ...state }, { ...before, ...looks })
  assert.equal(told, 1)
  assert.notEqual(visit, mine)
})
