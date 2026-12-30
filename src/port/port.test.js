import test from 'node:test'
import assert from 'node:assert/strict'
import { makePort, newSubmissionId, PortError } from './port.js'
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

test('a page gets a port without the functions of an app', () => {
  const core = createFake().port
  const page = createFake().browser()
  const without = makePort({ ...core, ...page }, { page: true })
  assert.equal('recoveryWrap' in without, false)
  assert.deepEqual(Object.keys(without), Object.keys(page))
  assert.ok(Object.isFrozen(without))
})

test('an error carries its name and its details', () => {
  const e = new PortError('limit', { limit: 'maxLinks' })
  assert.ok(e instanceof Error)
  assert.equal(e.type, 'limit')
  assert.equal(e.limit, 'maxLinks')
})

test('the port draws the id of a submission', () => {
  const ids = Array.from({ length: 100 }, newSubmissionId)
  for (const id of ids) assert.match(id, /^[0-9a-f]{32}$/)
  assert.equal(new Set(ids).size, 100)
})
