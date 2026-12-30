import test from 'node:test'
import assert from 'node:assert/strict'
import { createFake } from './fake.js'
import { exampleData, refused, DONE } from './testing.js'

const login = (fake, port = fake.port) => port.login({ password: fake.password })

test('sessionGet gives the Session of ui-endpoints 7.1, without the capability of administration', async () => {
  const { port } = createFake({ data: exampleData() })
  const account = '00010203-0405-0607-0809-0a0b0c0d0e0f'
  assert.deepEqual(await port.sessionGet({}), {
    capabilities: {
      'urn:ietf:params:jmap:core': {
        maxSizeUpload: 75497472, maxConcurrentUpload: 4, maxSizeRequest: 1048576, maxConcurrentRequests: 4,
        maxCallsInRequest: 16, maxObjectsInGet: 256, maxObjectsInSet: 256, collationAlgorithms: [],
      },
      'urn:ietf:params:jmap:submission': {},
      'urn:ietf:params:jmap:websocket': { url: 'wss://vault.example.org/jmap/ws', supportsPush: true },
      'urn:x-inkfoldmail:crypto': {},
    },
    accounts: {
      [account]: {
        name: 'alice', isPersonal: true, isReadOnly: false,
        accountCapabilities: {
          'urn:ietf:params:jmap:submission': { maxDelayedSend: 604800, submissionExtensions: {} },
          'urn:x-inkfoldmail:crypto': {},
        },
      },
    },
    primaryAccounts: { 'urn:ietf:params:jmap:submission': account, 'urn:x-inkfoldmail:crypto': account },
    username: 'alice',
    apiUrl: 'https://vault.example.org/jmap',
    downloadUrl: 'https://vault.example.org/jmap/download/{accountId}/{blobId}/{type}/{name}',
    uploadUrl: 'https://vault.example.org/jmap/upload/{accountId}',
    state: '_fIkOUlFz8r8WM1WTbcDiGmVLKBZys_zOCwEDRbU0FI',
  })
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
  assert.equal((await fake.port.sessionGet()).username, 'jamie')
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
  assert.equal((await fake.port.sessionGet()).username, 'jamie')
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
  const methods = ['mailbox', 'encryptedEmail', 'emailSubmission', 'device']
  const fake = createFake()
  for (const [name, f] of Object.entries(fake.port)) {
    await refused(f({ nonsense: 1 }), methods.some(m => name.startsWith(m)) ? 'invalidArguments' : 'notRequest')
  }
  fake.offline(true)
  for (const f of Object.values(fake.port)) await refused(f({}), 'notKnown')
})
