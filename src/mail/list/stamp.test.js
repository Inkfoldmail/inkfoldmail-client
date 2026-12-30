import test from 'node:test'
import assert from 'node:assert/strict'
import { stamp } from './stamp.js'

const at = (...parts) => new Date(...parts).getTime()
const letter = (came, sent = came) => ({ receivedHour: Math.floor(came / 3_600_000), date: sent === null ? null : sent / 1000 })
const now = at(2026, 3, 8, 12)

test('today has the time, yesterday its name, and older letters the day', () => {
  assert.equal(stamp(letter(at(2026, 3, 8, 10, 42)), now), '10:42 AM')
  assert.equal(stamp(letter(at(2026, 3, 7, 23, 59)), now), 'Yesterday')
  assert.equal(stamp(letter(at(2026, 3, 6, 0, 1)), now), 'Apr 6')
  assert.equal(stamp(letter(at(2025, 11, 31, 9)), now), 'Dec 31, 2025')
})

test('a sender cannot choose the time: a claim far from the arrival, or none, leaves the hour of arrival', () => {
  assert.equal(stamp(letter(at(2026, 3, 8, 10), at(2031, 0, 1)), now), '10 AM')
  assert.equal(stamp(letter(at(2026, 3, 8, 10), at(2026, 3, 8, 3, 20)), now), '10 AM')
  assert.equal(stamp(letter(at(2026, 3, 8, 10), null), now), '10 AM')
  assert.equal(stamp(letter(at(2026, 3, 8, 10), at(2026, 3, 8, 9, 58)), now), '9:58 AM', 'on its way over the full hour')
})
