import test from 'node:test'
import assert from 'node:assert/strict'
import { page, reason, wait } from './texts.js'

test('a wait is shown as the server gave it, to the second', () => {
  assert.equal(wait(900), '15 minutes')
  assert.equal(wait(61), '1 minute 1 second')
  assert.equal(wait(125), '2 minutes 5 seconds')
  assert.equal(wait(40), '40 seconds')
  assert.equal(wait(0), '0 seconds')
  assert.equal(reason({ type: 'rateLimit', retryAfter: 137 }), 'Too many attempts. Try again in 2 minutes 17 seconds.')
  assert.equal(reason({ type: 'rateLimit' }), 'Too many attempts. Try again later.')
})

test('a wrong password says nothing about the account', () => {
  assert.equal(reason({ type: 'wrongPassword' }), 'Wrong password. Try again.')
})

test('each page says only what the port reports', () => {
  const said = type => page({ type }).join(' ')
  assert.match(said('deviceRevoked'), /removed from the account/)
  assert.match(said('accountSuspended'), /suspended/)
  // The port gives these without a reason, or for another one.
  for (const type of ['keyNotAccepted', 'forbidden', 'notKnown', 'serverUnavailable', 'rateLimit', 'serverFail', 'a name of tomorrow']) assert.doesNotMatch(said(type), /removed|revoked|suspended/, type)
  assert.match(said('keyNotAccepted'), /does not say why/)
  assert.match(said('notKnown'), /did not answer/)
})
