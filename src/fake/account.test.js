import test from 'node:test'
import assert from 'node:assert/strict'
import { createFake } from './fake.js'
import { exampleData, refused, DONE } from './testing.js'

const login = (fake, port = fake.port) => port.login({ password: fake.password })

test('sessionGet gives what a screen draws, and nothing from below the port', async () => {
  const { port } = createFake({ data: exampleData() })
  assert.deepEqual(await port.sessionGet({}), {
    name: 'alice', address: 'alice@example.org', limits: { uploadBytes: 75497472, entries: 256, holdSeconds: 604800 },
    capabilities: { sending: true, news: true, web: true, administration: false },
  })
})

test('what a server lacks is a no in the capabilities, and its calls are refused', async () => {
  const fake = createFake()
  fake.capability('sending', false)
  fake.capability('news', false)
  fake.capability('administration', true)
  assert.deepEqual((await fake.port.sessionGet()).capabilities, { sending: false, news: false, web: true, administration: true })
  await refused(fake.port.emailSubmissionGet({ ids: null }), 'unknownMethod')
  await refused(fake.port.emailSubmissionSet({}), 'unknownMethod')
  await refused(fake.port.newsOpen({ dataTypes: null, onChange() {} }), 'notFound')
  assert.ok(await fake.port.mailboxGet({ ids: null }))
  assert.throws(() => fake.capability('urn:ietf:params:jmap:core', false), /no capability/)
})

test('logout ends the session, a second one counts as done, and login opens it again', async () => {
  const fake = createFake()
  assert.deepEqual(await fake.port.logout(), DONE)
  await refused(fake.port.sessionGet(), 'signedOut')
  await refused(fake.port.mailboxGet({ ids: null }), 'signedOut')
  assert.deepEqual(await fake.port.logout(), DONE)
  await refused(fake.port.login({ password: 'not it' }), 'wrongPassword')
  await refused(fake.port.sessionGet(), 'signedOut')
  assert.deepEqual(await login(fake), DONE)
  assert.equal((await fake.port.sessionGet()).name, 'jamie')
})

test('a new password needs a login of the last 15 minutes, and uses it up', async () => {
  const fake = createFake()
  const set = () => fake.port.passwordSet({ newPassword: 'a new one' })
  await refused(set(), 'passwordLoginNeeded')
  await login(fake)
  fake.advance(900)
  await refused(set(), 'passwordLoginNeeded')
  await login(fake)
  fake.advance(899)
  assert.deepEqual(await set(), DONE)
  await refused(set(), 'passwordLoginNeeded')
  await refused(fake.port.login({ password: 'sample password' }), 'wrongPassword')
  assert.deepEqual(await fake.port.login({ password: 'a new one' }), DONE)
})

test('a revoked device hears deviceRevoked, and its login is not accepted without a reason', async () => {
  const fake = createFake()
  fake.revoke()
  await refused(fake.port.sessionGet(), 'deviceRevoked')
  await refused(fake.port.mailboxGet({ ids: null }), 'deviceRevoked')
  await refused(login(fake), 'keyNotAccepted')
})

test('a suspended account is refused everywhere, keeps its login and comes back', async () => {
  const fake = createFake()
  fake.suspend(true)
  await refused(fake.port.sessionGet(), 'accountSuspended')
  await refused(fake.port.logout(), 'accountSuspended')
  await refused(login(fake), 'accountSuspended')
  fake.suspend(false)
  assert.equal((await fake.port.sessionGet()).name, 'jamie')
})

test('without a connection nothing is known', async () => {
  const fake = createFake()
  fake.offline(true)
  await refused(fake.port.sessionGet(), 'notKnown')
  fake.offline(false)
  assert.ok(await fake.port.sessionGet())
})

test('a lost answer looks the same whether the call ran or not', async () => {
  const fake = createFake()
  fake.loseAnswer('logout', { ran: false })
  const first = await refused(fake.port.logout(), 'notKnown')
  assert.ok(await fake.port.sessionGet())
  fake.loseAnswer('logout', { ran: true })
  const second = await refused(fake.port.logout(), 'notKnown')
  assert.deepEqual({ ...first }, { ...second })
  await refused(fake.port.sessionGet(), 'signedOut')
})

test('a planted refusal comes once, with its details', async () => {
  const fake = createFake()
  fake.refuse('login', 'rateLimit', { retryAfter: 900 })
  assert.equal((await refused(login(fake), 'rateLimit')).retryAfter, 900)
  assert.deepEqual(await login(fake), DONE)
  assert.throws(() => fake.refuse('noSuchCall', 'forbidden'), /noSuchCall/)
  assert.throws(() => fake.loseAnswer('noSuchCall', { ran: true }), /noSuchCall/)
})

test('calls to a path refuse a wrong shape as notRequest', async () => {
  const { port } = createFake()
  for (const args of [{}, { password: '' }, { password: 1 }, { password: 'x', name: 'jamie' }, null, [], 'x']) {
    await refused(port.login(args), 'notRequest')
  }
  await refused(port.sessionGet({ a: 1 }), 'notRequest')
  await refused(port.logout({ all: true }), 'notRequest')
  await refused(port.passwordSet({ newPassword: 'x', oldPassword: 'y' }), 'notRequest')
})

test('every function refuses an unknown member, and knows nothing without a connection', async () => {
  const methods = ['mailbox', 'encryptedEmail', 'emailSubmission', 'device', 'quota', 'thread']
  const fake = createFake(), page = fake.browser()
  for (const [name, own] of Object.entries(fake.port)) {
    const f = ['webBrowser', 'webLogin', 'webCollect'].includes(name) ? page[name] : own
    await refused(f({ nonsense: 1 }), methods.some(m => name.startsWith(m)) ? 'invalidArguments' : 'notRequest')
  }
  fake.offline(true)
  for (const f of Object.values(fake.port)) await refused(f({}), 'notKnown')
})
