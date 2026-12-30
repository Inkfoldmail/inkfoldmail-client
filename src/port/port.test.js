import test from 'node:test'
import assert from 'node:assert/strict'
import { makePort, PortError } from './port.js'
import { createFake } from '../fake/fake.js'

test('a core that lacks a function is refused by name', () => {
  assert.throws(() => makePort({}), /the core lacks sessionGet, login/)
})

test('the port shows nothing of the core but its functions', () => {
  const { port } = createFake()
  const core = { ...port, secret: 1 }
  assert.deepEqual(Object.keys(makePort(core)).sort(), Object.keys(port).sort())
  assert.equal(makePort(core).secret, undefined)
  assert.ok(Object.isFrozen(makePort(core)))
})

test('an error carries its name and its details', () => {
  const e = new PortError('limit', { limit: 'maxLinks' })
  assert.ok(e instanceof Error)
  assert.equal(e.type, 'limit')
  assert.equal(e.limit, 'maxLinks')
})
