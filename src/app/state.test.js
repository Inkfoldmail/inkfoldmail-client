import test from 'node:test'
import assert from 'node:assert/strict'
import { change, forget, onForget, state, visit } from './state.js'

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
