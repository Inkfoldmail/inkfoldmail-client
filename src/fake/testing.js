// For the tests only (it needs Node): helpers, and the account that the examples of `ui-endpoints.md` describe.
import assert from 'node:assert/strict'

export const DONE = { done: true }

/** Waits for a refusal of this type and gives it back. */
export async function refused(promise, type) {
  let result
  try {
    result = await promise
  } catch (e) {
    assert.equal(e.name, 'PortError', String(e.stack))
    assert.equal(e.type, type)
    return e
  }
  assert.fail(`expected ${type}, got ${JSON.stringify(result)}`)
}

const alice = { name: 'Alice', address: 'alice@example.org' }

/** `m1` and `m2` at `s2`; the letters `e8` and `e7Q` at `s4K2`; one device. */
export const exampleData = () => ({
  now: 1778803200,
  username: 'alice',
  password: 'example password',
  me: alice,
  mailboxes: [{ role: 'inbox', name: 'Inbox', sort: 0 }, { role: 'junk', name: 'Spam', sort: 1 }],
  letterState: 4738,
  letters: [8, 250].map(n => ({
    n, mailboxes: [1], keywords: ['$seen'], receivedHour: 494112, sizeBucket: 2,
    from: { name: 'Bob', address: 'bob@example.com' }, to: [alice], subject: 'Hello', date: 1778803200, text: 'Hello Alice.',
  })),
  devices: [{ id: 'dddab0c5fe1ec70989d926c1d6e988d2', name: 'Laptop', created: 1778803200, kind: 1 }],
})

/** Lets the fake deliver its news, which come after the call that caused them. */
export const news = () => new Promise(resolve => setTimeout(resolve))
