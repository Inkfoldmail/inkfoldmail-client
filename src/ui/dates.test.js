import test from 'node:test'
import assert from 'node:assert/strict'
import { monthGrid, shift, shiftMonth } from './dates.js'

test('April 2026 starts on a Wednesday: its sheet runs from Monday 30 March to Sunday 3 May', () => {
  const days = monthGrid('2026-04-08')
  assert.equal(days.length, 35)
  assert.deepEqual([days[0], days.at(-1)], ['2026-03-30', '2026-05-03'])
})

test('a month that touches six weeks gets six', () => {
  const days = monthGrid('2026-08-15')
  assert.equal(days.length, 42)
  assert.deepEqual([days[0], days.at(-1)], ['2026-07-27', '2026-09-06'])
})

test('steps cross the ends of months and years', () => {
  assert.equal(shift('2026-12-31', 1), '2027-01-01')
  assert.equal(shiftMonth('2026-01-31', 1), '2026-02-01')
  assert.equal(shiftMonth('2026-01-31', -1), '2025-12-01')
})
