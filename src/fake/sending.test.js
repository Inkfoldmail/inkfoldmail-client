import test from 'node:test'
import assert from 'node:assert/strict'
import { createFake } from './fake.js'
import { exampleData, refused } from './testing.js'

const ID = 'd24d31ffb4ef5d15fba115260bc3c0e0'
const bob = { name: 'Bob', address: 'bob@example.com' }
const letter = (more = {}) => ({ to: [bob], subject: 'Hello', text: 'Hello Bob.', ...more })
const id = n => n.toString(16).padStart(32, '0')
const example = () => createFake({ data: exampleData() })
const send = (fake, create) => fake.port.emailSubmissionSet({ create: { k1: { id: ID, letter: letter(), ...create } } })
const state = async (port, ids = [ID]) => (await port.emailSubmissionGet({ ids })).list[0]

test('emailSubmissionSet and emailSubmissionGet: the examples of ui-endpoints 11.2', async () => {
  const fake = example()
  assert.deepEqual(await send(fake, { holdUntil: 1778803210 }), {
    created: { k1: { id: ID, state: 'held', failure: null, updated: 1778803200 } }, notCreated: {}, updated: {}, notUpdated: {},
  })
  // Two recipients: Bob, and the member's own copy
  assert.deepEqual(await fake.port.emailSubmissionGet({ ids: null }), {
    list: [{ id: ID, recipientCount: 2, holdUntil: 1778803210, state: 'held', failure: null, updated: 1778803200, letter: letter() }], notFound: [],
  })
  fake.advance(10)
  fake.settle(ID, 'sending')
  assert.deepEqual(await fake.port.emailSubmissionSet({ update: { [ID]: { state: 'canceled' } } }),
    { created: {}, notCreated: {}, updated: {}, notUpdated: { [ID]: { type: 'cannotUnsend' } } })
})

test('undo works while held and queued, again on a canceled one, and never after', async () => {
  const fake = example()
  const cancel = async n => (await fake.port.emailSubmissionSet({ update: { [id(n)]: { state: 'canceled' } } })).notUpdated[id(n)]?.type ?? 'canceled'
  const at = async (n, ...states) => {
    await send(fake, { id: id(n) })
    for (const s of states) fake.settle(id(n), ...[s].flat())
    return cancel(n)
  }
  assert.equal(await at(1), 'canceled')
  assert.equal(await cancel(1), 'canceled')
  await send(fake, { id: id(2), holdUntil: 1778803210 })
  assert.equal(await cancel(2), 'canceled')
  assert.equal(await at(3, 'sending'), 'cannotUnsend')
  assert.equal(await at(4, 'sending', 'unknown'), 'cannotUnsend')
  assert.equal(await at(5, 'sending', 'delivered'), 'cannotUnsend')
  assert.equal(await at(6, 'sending', ['failed', 'refused']), 'cannotUnsend')
  assert.equal(await cancel(7), 'notFound')
  assert.equal((await state(fake.port, [id(1)])).state, 'canceled')
})

test('a held letter waits for its time by the server\'s clock', async () => {
  const fake = example()
  const { now } = fake
  await send(fake, { holdUntil: now + 10 })
  fake.advance(9)
  assert.equal((await state(fake.port)).state, 'held')
  fake.advance(1)
  assert.deepEqual([(await state(fake.port)).state, (await state(fake.port)).updated], ['queued', now + 10])
  const past = await send(fake, { id: id(1), holdUntil: now })
  assert.equal(past.created.k1.state, 'queued')
  assert.equal((await send(fake, { id: id(2), holdUntil: fake.now + 604_800 })).created.k1.state, 'held')
  assert.deepEqual((await send(fake, { id: id(3), holdUntil: fake.now + 604_801 })).notCreated, { k1: { type: 'invalidProperties', properties: ['holdUntil'] } })
})

test('a lost answer: the same id again never makes a second letter', async () => {
  const fake = example()
  fake.loseAnswer('emailSubmissionSet', { ran: false })
  await refused(send(fake), 'notKnown')
  assert.deepEqual((await fake.port.emailSubmissionGet({ ids: [ID] })).notFound, [ID])
  fake.loseAnswer('emailSubmissionSet', { ran: true })
  await refused(send(fake), 'notKnown')
  assert.deepEqual((await send(fake)).notCreated, { k1: { type: 'alreadyExists', existingId: ID } })
  assert.equal((await fake.port.emailSubmissionGet({ ids: null })).list.length, 1)
  assert.equal((await state(fake.port)).state, 'queued')
})

test('unknown stays in the default list, can still end, and only the device that sent it has the letter', async () => {
  const fake = createFake()
  await send(fake)
  fake.settle(ID, 'sending')
  assert.equal((await state(fake.port, null)).state, 'sending')
  fake.settle(ID, 'unknown')
  assert.deepEqual((await state(fake.port, null)).letter, letter())
  assert.equal((await state(fake.device('2'.repeat(32)), null)).letter, null)
  fake.settle(ID, 'delivered')
  assert.deepEqual((await fake.port.emailSubmissionGet({ ids: null })).list, [])
  assert.equal((await state(fake.port)).state, 'delivered')
})

test('the states move only as SCR-005 has it', async () => {
  const fake = example()
  await send(fake)
  assert.throws(() => fake.settle(ID, 'delivered'), /queued/)
  assert.throws(() => fake.settle(id(9), 'sending'), /no submission/)
  fake.settle(ID, 'sending')
  assert.throws(() => fake.settle(ID, 'queued'), /sending/)
  assert.throws(() => fake.settle(ID, 'failed'), /failure/)
  assert.throws(() => fake.settle(ID, 'failed', 'lost'), /failure/)
  fake.settle(ID, 'failed', 'keyExpired')
  assert.equal((await state(fake.port)).failure, 'keyExpired')
  assert.throws(() => fake.settle(ID, 'unknown'), /failed/)
})

test('a delivered letter comes back as the member\'s own copy, without its blind recipients', async () => {
  const fake = example()
  await send(fake, { letter: letter({ bcc: [{ name: 'Eve', address: 'eve@example.com' }] }) })
  fake.settle(ID, 'sending')
  fake.settle(ID, 'delivered')
  const [copy] = (await fake.port.encryptedEmailQuery({ filter: { inMailbox: 'm1', notKeyword: '$seen' } })).ids
  const open = await fake.port.letterOpen({ id: copy })
  assert.deepEqual([open.from.address, open.to, open.text], ['alice@example.org', [bob], 'Hello Bob.'])
  assert.doesNotMatch(JSON.stringify(open), /eve/)
})

test('an undelivered letter shows only its state: the form of a returned mail is not designed', async () => {
  const fake = example()
  const before = await fake.port.encryptedEmailQuery({})
  await send(fake)
  fake.settle(ID, 'sending')
  fake.settle(ID, 'failed', 'undelivered')
  const { state: now, failure } = await state(fake.port)
  assert.deepEqual([now, failure], ['failed', 'undelivered'])
  assert.deepEqual(await fake.port.encryptedEmailQuery({}), before)
})

test('unknown ends as delivered or undelivered, and never as "safe to send again" (SCR-096)', async () => {
  const fake = example()
  await send(fake)
  fake.settle(ID, 'sending')
  fake.settle(ID, 'unknown')
  assert.throws(() => fake.settle(ID, 'failed', 'keyExpired'), /failure/)
  assert.throws(() => fake.settle(ID, 'failed', 'refused'), /failure/)
  assert.equal((await state(fake.port)).state, 'unknown')
  fake.settle(ID, 'failed', 'undelivered')
  assert.equal((await state(fake.port)).failure, 'undelivered')
})

test('100 recipients with the own copy pass, one more is refused, and one person counts once', async () => {
  const fake = example()
  const people = n => Array.from({ length: n }, (_, i) => ({ name: '', address: `p${i}@example.com` }))
  await send(fake, { letter: letter({ to: people(50), cc: people(99) }) })
  assert.equal((await state(fake.port)).recipientCount, 100)
  await refused(send(fake, { id: id(1), letter: letter({ to: people(100) }) }), 'invalidArguments')
  const own = { name: 'Alice', address: 'alice@example.org' }
  await send(fake, { id: id(2), letter: letter({ to: people(99), bcc: [own] }) })
  assert.equal((await state(fake.port, [id(2)])).recipientCount, 100)
  await refused(send(fake, { id: id(3), letter: letter({ to: [] }) }), 'invalidArguments')
})

test('a letter larger than an upload is refused, and a large one is not a large request', async () => {
  const fake = example()
  const withFile = size => letter({ text: 'x', subject: 'y', attachments: [{ name: 'f', type: 'application/zip', bytes: new Uint8Array(size) }] })
  assert.ok((await send(fake, { letter: withFile(2_000_000) })).created.k1)
  assert.deepEqual((await send(fake, { id: id(1), letter: withFile(75_497_472) })).notCreated, { k1: { type: 'limit', limit: 'maxSizeUpload' } })
})

test('2,000 letters may wait and the next one is tooManyWaiting; the default list has 256', async () => {
  const fake = example()
  for (let i = 0; i < 2000; i += 250) {
    const create = Object.fromEntries(Array.from({ length: 250 }, (_, j) => ['k' + j, { id: id(i + j + 1), letter: letter() }]))
    assert.deepEqual((await fake.port.emailSubmissionSet({ create })).notCreated, {})
  }
  assert.deepEqual((await send(fake)).notCreated, { k1: { type: 'tooManyWaiting' } })
  assert.equal((await fake.port.emailSubmissionGet({ ids: null })).list.length, 256)
  fake.settle(id(1), 'sending')
  assert.ok((await send(fake)).created.k1, 'one that is being sent does not count')
})

test('without a key to seal with nothing is sent', async () => {
  const fake = example()
  fake.canSeal(false)
  assert.deepEqual((await send(fake)).notCreated, { k1: { type: 'cannotSendYet' } })
  assert.deepEqual((await fake.port.emailSubmissionGet({ ids: null })).list, [])
  fake.canSeal(true)
  assert.ok((await send(fake)).created.k1)
})

test('wrong forms are refused whole, and nothing is sent', async () => {
  const { port } = example()
  const create = entry => ({ create: { k1: { id: ID, letter: letter(), ...entry } } })
  for (const args of [
    { create: { k1: { letter: letter() } } }, create({ id: ID.toUpperCase() }), create({ holdUntil: -1 }), create({ holdUntil: 1.5 }), create({ keyId: 'x' }),
    create({ recipientCount: 1 }), create({ letter: { to: [bob] } }), create({ letter: letter({ from: bob }) }), create({ letter: letter({ to: ['bob@example.com'] }) }),
    create({ letter: letter({ to: [{ name: '', address: 'no address' }] }) }), create({ letter: letter({ attachments: [{ name: 'a', type: 'b', bytes: 'c' }] }) }),
    { update: { [ID]: { state: 'queued' } } }, { update: { [ID]: {} } }, { destroy: [ID] }, { ifInState: 's1' },
  ]) await refused(port.emailSubmissionSet(args), 'invalidArguments')
  await refused(port.emailSubmissionGet({}), 'invalidArguments')
  await refused(port.emailSubmissionGet({ ids: null, properties: ['state'] }), 'invalidArguments')
  await refused(port.emailSubmissionGet({ ids: Array.from({ length: 257 }, (_, i) => id(i)) }), 'requestTooLarge')
  assert.deepEqual((await port.emailSubmissionGet({ ids: null })).list, [])
})

test('several letters in one call: each has its own answer', async () => {
  const fake = example()
  await send(fake)
  const large = letter({ attachments: [{ name: 'f', type: 'application/zip', bytes: new Uint8Array(75_497_472) }] })
  const answer = await fake.port.emailSubmissionSet({
    create: { a: { id: id(1), letter: letter() }, b: { id: id(2), letter: large }, c: { id: ID, letter: letter() }, d: { id: id(4), letter: letter() } },
  })
  assert.deepEqual(Object.keys(answer.created), ['a', 'd'])
  assert.deepEqual(answer.notCreated, { b: { type: 'limit', limit: 'maxSizeUpload' }, c: { type: 'alreadyExists', existingId: ID } })
})

test('a full store is storageFull, and a repeat of a letter that is there is still alreadyExists', async () => {
  const fake = example()
  await send(fake)
  fake.storageFull(true)
  assert.deepEqual((await send(fake, { id: id(1) })).notCreated, { k1: { type: 'storageFull' } })
  assert.equal((await send(fake)).notCreated.k1.type, 'alreadyExists')
  fake.storageFull(false)
  assert.ok((await send(fake, { id: id(1) })).created.k1)
})

// --- Quota (ui-endpoints 12.1)

test('quotaGet: the form of the example, and what is charged', async () => {
  const fake = example()
  const quota = async () => (await fake.port.quotaGet({ ids: null })).list[0]
  // Two letters of up to 64 KiB each: the size is rounded up
  const both = { list: [{ id: 'singleton', used: 131072, hardLimit: 5368709120 }], notFound: [] }
  assert.deepEqual(await fake.port.quotaGet({ ids: null }), both)
  assert.deepEqual(await fake.port.quotaGet({ ids: ['singleton', 'other'] }), { ...both, notFound: ['other'] })
  assert.deepEqual(await fake.port.quotaGet({ ids: [] }), { list: [], notFound: [] })
  await refused(fake.port.quotaGet({}), 'invalidArguments')
  await refused(fake.port.quotaGet({ ids: null, properties: ['used'] }), 'invalidArguments')
  await refused(fake.port.quotaGet({ ids: Array(257).fill('singleton') }), 'requestTooLarge')
  await send(fake)
  assert.equal((await quota()).used, 131072 + 4096, 'a letter on its way out')
  fake.settle(ID, 'sending')
  fake.settle(ID, 'delivered')
  assert.equal((await quota()).used, 131072 + 4096, 'the own copy, and no longer the one on its way')
  fake.storageFull(true)
  assert.equal((await quota()).used, 5368709120)
})
