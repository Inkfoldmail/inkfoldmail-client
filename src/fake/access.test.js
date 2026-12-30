import test from 'node:test'
import assert from 'node:assert/strict'
import { createFake } from './fake.js'
import { DONE, exampleData, refused } from './testing.js'

const login = (fake, port = fake.port, password = fake.password) => port.login({ password })
const devices = async port => (await port.deviceGet({ ids: null })).list
const NEW = { password: 'chosen by the member' }

// --- Device: the examples of ui-endpoints 12.3

test('deviceGet, deviceSet and deviceRevoke: the examples', async () => {
  const id = 'dddab0c5fe1ec70989d926c1d6e988d2'
  const data = exampleData()
  data.devices.push({ id: '1'.repeat(32), name: null, created: 1778803200, kind: 1 })
  const fake = createFake({ data })
  const port = fake.device('1'.repeat(32))
  assert.deepEqual(await port.deviceGet({ ids: [id, 'f'.repeat(32)] }),
    { list: [{ id, name: 'Laptop', created: 1778803200, revoked: false, current: false }], notFound: ['f'.repeat(32)] })
  assert.deepEqual(await port.deviceSet({ update: { [id]: { name: 'Old laptop' }, ['f'.repeat(32)]: { name: 'x' } } }),
    { updated: { [id]: null }, notUpdated: { ['f'.repeat(32)]: { type: 'notFound' } } })
  assert.deepEqual((await devices(port)).map(d => [d.name, d.current]), [[null, true], ['Old laptop', false]])
  assert.deepEqual(await port.deviceRevoke({ ids: [id] }), { revoked: [id], notRevoked: {} })
  await refused(fake.port.sessionGet(), 'deviceRevoked')
  assert.deepEqual(await port.deviceRevoke({ ids: [id, '1'.repeat(32), 'f'.repeat(32)] }),
    { revoked: [id], notRevoked: { ['1'.repeat(32)]: { type: 'forbidden' }, ['f'.repeat(32)]: { type: 'notFound' } } })
  assert.equal((await port.deviceGet({ ids: [id] })).list[0].revoked, true)
})

test('device calls refuse wrong forms', async () => {
  const { port } = createFake()
  const ids = n => Array.from({ length: n }, (_, i) => String(i).padStart(32, '0'))
  for (const args of [{ ids: [] }, { ids: ids(17) }, { ids: null }, {}, { ids: ids(1), stolen: true }]) await refused(port.deviceRevoke(args), 'invalidArguments')
  await refused(port.deviceRevoke({ ids: ids(257) }), 'requestTooLarge')
  await refused(port.deviceGet({ ids: ids(257) }), 'requestTooLarge')
  await refused(port.deviceGet({ ids: null, properties: ['name'] }), 'invalidArguments')
  await refused(port.deviceSet({ update: { ['1'.repeat(32)]: { encName: 'AQID' } } }), 'invalidArguments')
  await refused(port.deviceSet({ update: {}, create: {} }), 'invalidArguments')
})

// --- Joining (SCR-070, 6 and 7; SCR-101)

const INVITE = 'inkfoldmail://enrol?v=1&h=vault.example.org&port=443&mode=tailnet&spki=LXEWQrcmsEQBYnyp-6wy9chTD7GQPMTbAiWHF5IaSIE&iid=oaGhoaGhoaGhoaGhoaGhoaGhoaGhoaGhoaGhoaGhoaE&inst=EBESExQVFhcYGRobHB0eHw&acc=AAECAwQFBgcICQoLDA0ODw&ck=oqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqI&s=QEFCQ0RFRkdISUpLTE1OTw'
const LINK = 'inkfoldmail://link?v=1&h=vault.example.org&port=443&mode=tailnet&spki=LXEWQrcmsEQBYnyp-6wy9chTD7GQPMTbAiWHF5IaSIE&inst=EBESExQVFhcYGRobHB0eHw&acc=AAECAwQFBgcICQoLDA0ODw&aik=sbGxsbGxsbGxsbGxsbGxsbGxsbGxsbGxsbGxsbGxsbE&c=qT5kM0QJD0Y5XxOVfWSJVC7b8FjuMb45W7RwkEY9-JA&s=UFFSU1RVVldYWVpbXF1eXw'

async function toWords(fake, port = fake.port) {
  await port.enrolInvite({ invite: fake.invite })
  return (await port.enrolWords()).words
}

test('from the invite of SCR-101 to an open mailbox', async () => {
  const fake = createFake({ invited: true })
  assert.equal(fake.invite, INVITE)
  assert.deepEqual(await fake.port.enrolInvite({ invite: INVITE }), { name: 'Example home', address: 'https://vault.example.org' })
  const { words, sheet } = await fake.port.enrolWords()
  assert.equal(words.length, 24)
  assert.deepEqual(sheet, {
    address: 'https://vault.example.org', spki: 'LXEWQrcmsEQBYnyp-6wy9chTD7GQPMTbAiWHF5IaSIE', installId: 'EBESExQVFhcYGRobHB0eHw',
    accountId: '00010203-0405-0607-0809-0a0b0c0d0e0f',
  })
  await refused(fake.port.login(NEW), 'keyNotAccepted')
  assert.deepEqual(await fake.port.enrolAccount({ words, ...NEW }), DONE)
  await refused(fake.port.login(NEW), 'forbidden')
  assert.deepEqual(await fake.port.enrolActivate(), DONE)
  assert.deepEqual(await fake.port.enrolActivate(), DONE)
  await refused(fake.port.sessionGet(), 'signedOut')
  assert.deepEqual(await fake.port.login(NEW), DONE)
  assert.deepEqual((await fake.port.mailboxGet({ ids: null })).list.map(m => m.role), ['inbox', 'junk'])
  assert.deepEqual((await fake.port.encryptedEmailQuery({})).ids, [])
  assert.deepEqual((await devices(fake.port)).map(d => [d.current, d.revoked]), [[true, false]])
})

test('words typed wrong are refused, nothing is sent, and the invite stays unused', async () => {
  const fake = createFake({ invited: true })
  const words = await toWords(fake)
  const swapped = [words[1], words[0], ...words.slice(2)]
  for (const typed of [swapped, words.slice(1), [...words, 'art'], []]) await refused(fake.port.enrolAccount({ words: typed, ...NEW }), 'wrongWords')
  const other = fake.device()
  assert.deepEqual(await other.enrolAccount({ words: await toWords(fake, other), ...NEW }), DONE)
})

test('an app that was closed begins with new words', async () => {
  const fake = createFake({ invited: true })
  const first = await toWords(fake), second = await toWords(fake)
  assert.notDeepEqual(first, second)
  await refused(fake.port.enrolAccount({ words: first, ...NEW }), 'wrongWords')
  assert.deepEqual(await fake.port.enrolAccount({ words: second, ...NEW }), DONE)
})

test('a lost answer: the same again is done, anything else is inviteUsed', async () => {
  const fake = createFake({ invited: true })
  const words = await toWords(fake)
  fake.loseAnswer('enrolAccount', { ran: true })
  await refused(fake.port.enrolAccount({ words, ...NEW }), 'notKnown')
  fake.edge(false)
  assert.deepEqual(await fake.port.enrolAccount({ words, ...NEW }), DONE)
  await refused(fake.port.enrolAccount({ words, password: 'another' }), 'inviteUsed')
  const late = fake.device()
  await refused(late.enrolAccount({ words: await toWords(fake, late), ...NEW }), 'inviteUsed')
  await refused(late.enrolActivate(), 'keyNotAccepted')
})

test('an expired and a withdrawn invite look the same, and a used one can still be activated', async () => {
  const fake = createFake({ invited: true })
  let words = await toWords(fake)
  fake.advance(86_399)
  await fake.port.enrolAccount({ words, ...NEW })
  fake.advance(1)
  await refused(fake.port.enrolAccount({ words, ...NEW }), 'keyNotAccepted')
  assert.deepEqual(await fake.port.enrolActivate(), DONE)

  const expired = createFake({ invited: true })
  words = await toWords(expired)
  expired.advance(86_400)
  await refused(expired.port.enrolAccount({ words, ...NEW }), 'keyNotAccepted')

  const withdrawn = createFake({ invited: true })
  words = await toWords(withdrawn)
  withdrawn.withdrawInvite()
  await refused(withdrawn.port.enrolAccount({ words, ...NEW }), 'keyNotAccepted')
})

test('no account without the edge, and the invite stays unused', async () => {
  const fake = createFake({ invited: true })
  const words = await toWords(fake)
  fake.edge(false)
  await refused(fake.port.enrolAccount({ words, ...NEW }), 'edgeUnreachable')
  fake.edge(true)
  assert.deepEqual(await fake.port.enrolAccount({ words, ...NEW }), DONE)
})

test('the steps of joining have an order', async () => {
  const { port } = createFake({ invited: true })
  await refused(port.enrolWords(), 'outOfTurn')
  await refused(port.enrolAccount({ words: [], ...NEW }), 'outOfTurn')
  await refused(port.enrolActivate(), 'outOfTurn')
  await refused(port.linkCollect(), 'outOfTurn')
  await refused(port.recoveryDevice({ ...NEW, revoke: [] }), 'outOfTurn')
})

test('the texts of an invite and a link have one spelling (SCR-101, point 3)', async () => {
  const { port } = createFake({ invited: true })
  const change = (from, to) => INVITE.replace(from, to)
  const host = h => change('vault.example.org', h)
  for (const invite of [
    LINK, change('enrol', 'Enrol'), change('v=1', 'v=2'), change('tailnet', 'public'), change('443', '0443'), change('443', '0'), change('443', '65536'),
    change('&s=', '&x=1&s='), INVITE + '&x=1', INVITE.slice(0, -1), change(/w$/, 'x'), change('SIE&iid', 'SIF&iid'),
    host('Vault.example.org'), host('vault_1.example.org'), host('10.0.0.1'), host('a.1'), host('.a'), host('a.'), host('a..b'), host(''), host('a%2E'),
    host('a'.repeat(241)),
  ]) await refused(port.enrolInvite({ invite }), 'wrongText')
  // well-formed, but another server
  for (const invite of [host('a'.repeat(240)), host('xn--a.example'), change('443', '65535')]) await refused(port.enrolInvite({ invite }), 'serverMismatch')
  await refused(port.linkDevice({ link: INVITE }), 'wrongText')
  await refused(port.linkDevice({ link: LINK }), 'keyNotAccepted')
  await refused(port.enrolInvite({ invite: INVITE, name: 'x' }), 'notRequest')
})

test('an invite or link of another server stops', async () => {
  const fake = createFake({ invited: true })
  const other = 'A'.repeat(43)
  for (const member of ['spki', 'iid', 'ck']) {
    await refused(fake.port.enrolInvite({ invite: INVITE.replace(new RegExp(`${member}=[^&]*`), `${member}=${other}`) }), 'serverMismatch')
  }
  await refused(fake.port.linkDevice({ link: LINK.replace(/spki=[^&]*/, `spki=${other}`) }), 'serverMismatch')
  await refused(fake.port.enrolWords(), 'outOfTurn')
})

// --- Linking (SCR-071, 1 to 5; SCR-101, 9)

/** Goes as far as the six digits on the new device. */
async function toDigits(fake, next = fake.device()) {
  const { linkKey, link } = await fake.port.linkCreate()
  await next.linkDevice({ link })
  await fake.port.linkPending({ linkKey })
  await fake.port.linkReveal({ linkKey })
  return { next, linkKey, link, digits: (await next.linkCollect()).digits }
}
const other = digits => (digits[0] === '9' ? '0' : '9') + digits.slice(1)

test('a second device joins, from both ends', async () => {
  const fake = createFake()
  const next = fake.device()
  const { linkKey, link, expires } = await fake.port.linkCreate()
  assert.equal(expires, fake.now + 900)
  assert.equal(link.length, 287)
  assert.deepEqual(await fake.port.linkPending({ linkKey }), { handover: null })
  assert.deepEqual(await next.linkDevice({ link }), DONE)
  assert.deepEqual(await next.linkDevice({ link }), DONE, 'the same again')
  assert.deepEqual(await next.linkCollect(), { state: 'waiting' })
  const { handover } = await fake.port.linkPending({ linkKey })
  assert.match(handover.deviceId, /^[0-9a-f]{32}$/)
  assert.deepEqual(await fake.port.linkReveal({ linkKey }), DONE)
  const { state, digits } = await next.linkCollect()
  assert.equal(state, 'waiting')
  assert.match(digits, /^\d{6}$/)
  await refused(fake.port.linkApprove({ linkKey, digits }), 'forbidden')
  await login(fake)
  assert.deepEqual(await fake.port.linkApprove({ linkKey, digits }), DONE)
  await refused(next.sessionGet(), 'signedOut')
  assert.deepEqual(await next.linkCollect(), { state: 'approved' })
  assert.deepEqual(await login(fake, next), DONE)
  const mine = (await devices(next)).find(d => d.current)
  assert.deepEqual([mine.id, mine.name, mine.revoked], [handover.deviceId, null, false])
  assert.equal((await next.encryptedEmailQuery({})).ids.length, 14)
})

test('one side alone adds nothing', async () => {
  const fake = createFake()
  await login(fake)
  const before = (await devices(fake.port)).length
  const { linkKey, link } = await fake.port.linkCreate()
  await refused(fake.port.linkApprove({ linkKey, digits: '000000' }), 'linkUsed')
  const next = fake.device()
  await next.linkDevice({ link })
  await refused(login(fake, next), 'keyNotAccepted')
  await refused(fake.port.linkApprove({ linkKey, digits: '000000' }), 'linkUsed')
  assert.equal((await devices(fake.port)).length, before)
})

test('three wrong tries end the link at both ends', async () => {
  const fake = createFake()
  await login(fake)
  const { next, linkKey, digits } = await toDigits(fake)
  for (const triesLeft of [2, 1, 0]) {
    assert.equal((await refused(fake.port.linkApprove({ linkKey, digits: other(digits) }), 'wrongDigits')).triesLeft, triesLeft)
  }
  await refused(fake.port.linkApprove({ linkKey, digits }), 'linkUsed')
  await refused(fake.port.linkPending({ linkKey }), 'linkUsed')
  await refused(next.linkCollect(), 'keyNotAccepted')
})

test('two wrong tries and then the right digits: approved', async () => {
  const fake = createFake()
  await login(fake)
  const { linkKey, digits } = await toDigits(fake)
  await refused(fake.port.linkApprove({ linkKey, digits: other(digits) }), 'wrongDigits')
  await refused(fake.port.linkApprove({ linkKey, digits: '12345' }), 'notRequest')
  await refused(fake.port.linkApprove({ linkKey, digits: other(digits) }), 'wrongDigits')
  assert.deepEqual(await fake.port.linkApprove({ linkKey, digits }), DONE)
  await refused(fake.port.linkApprove({ linkKey, digits }), 'linkUsed')
})

test('a link ends after 15 minutes', async () => {
  const fake = createFake()
  await login(fake)
  const { next, linkKey, link, digits } = await toDigits(fake)
  fake.advance(899)
  assert.equal((await next.linkCollect()).digits, digits)
  fake.advance(1)
  await refused(next.linkCollect(), 'keyNotAccepted')
  await refused(fake.device().linkDevice({ link }), 'keyNotAccepted')
  for (const name of ['linkPending', 'linkReveal']) await refused(fake.port[name]({ linkKey }), 'linkUsed')
  await refused(fake.port.linkApprove({ linkKey, digits }), 'linkUsed')
})

test('the first new device counts, and a second one hears linkUsed', async () => {
  const fake = createFake()
  const { link } = await toDigits(fake)
  await refused(fake.device().linkDevice({ link }), 'linkUsed')
})

test('reveal only after a hand-over was given, and once', async () => {
  const fake = createFake()
  const { linkKey, link } = await fake.port.linkCreate()
  await refused(fake.port.linkReveal({ linkKey }), 'linkUsed')
  await fake.device().linkDevice({ link })
  await refused(fake.port.linkReveal({ linkKey }), 'linkUsed')
  await fake.port.linkPending({ linkKey })
  fake.loseAnswer('linkReveal', { ran: true })
  await refused(fake.port.linkReveal({ linkKey }), 'notKnown')
  await refused(fake.port.linkReveal({ linkKey }), 'linkUsed')
  await refused(fake.port.linkPending({ linkKey: 'A'.repeat(43) }), 'linkUsed')
})

test('four links may be open; the fifth is limit maxLinks until one ends', async () => {
  const fake = createFake()
  const links = []
  for (let i = 0; i < 4; i++) links.push((await fake.port.linkCreate()).link)
  assert.equal(new Set(links).size, 4)
  assert.equal((await refused(fake.port.linkCreate(), 'limit')).limit, 'maxLinks')
  fake.advance(900)
  assert.ok((await fake.port.linkCreate()).link)
})

test('the 17th device is refused, and so is one without the edge', async () => {
  const data = exampleData()
  data.devices.push(...Array.from({ length: 14 }, (_, i) => ({ id: String(i).padStart(32, '0'), name: 'x', created: 1, kind: 1 })))
  const fake = createFake({ data })
  await login(fake)
  const sixteenth = await toDigits(fake), seventeenth = await toDigits(fake)
  fake.edge(false)
  await refused(fake.port.linkApprove(sixteenth), 'notRequest')
  const approve = ({ linkKey, digits }) => fake.port.linkApprove({ linkKey, digits })
  await refused(approve(sixteenth), 'edgeUnreachable')
  fake.edge(true)
  assert.deepEqual(await approve(sixteenth), DONE)
  await refused(approve(seventeenth), 'tooManyDevices')
  assert.equal((await devices(fake.port)).length, 16)
})

test('a revoked phone comes back by a link, as a new device', async () => {
  const fake = createFake()
  const phone = fake.device('2'.repeat(32))
  await fake.port.deviceRevoke({ ids: ['2'.repeat(32)] })
  await refused(phone.sessionGet(), 'deviceRevoked')
  await login(fake)
  const { linkKey, digits } = await toDigits(fake, phone)
  await fake.port.linkApprove({ linkKey, digits })
  await phone.linkCollect()
  await login(fake, phone)
  const mine = (await devices(phone)).find(d => d.current)
  assert.notEqual(mine.id, '2'.repeat(32))
  assert.equal((await phone.deviceGet({ ids: ['2'.repeat(32)] })).list[0].revoked, true)
})

// --- Recovery (SCR-071, 6)

test('the words and the sheet bring the mail back on a new device', async () => {
  const fake = createFake()
  const next = fake.device()
  const { sheet, words } = fake
  const { devices: listed } = await next.recoveryWrap({ sheet, words })
  assert.deepEqual(listed.map(d => [d.id[0], d.kind]), [['1', 1], ['2', 1], ['3', 1]])
  assert.equal(listed[0].added, Date.UTC(2026, 2, 1, 12) / 1000)
  assert.deepEqual(await next.recoveryDevice({ ...NEW, revoke: [listed[0].id, listed[1].id] }), DONE)
  await refused(fake.port.sessionGet(), 'signedOut')
  await refused(fake.port.login(NEW), 'keyNotAccepted')
  await refused(next.login({ password: 'sample password' }), 'wrongPassword')
  assert.deepEqual(await next.login(NEW), DONE)
  assert.equal((await next.encryptedEmailQuery({})).ids.length, 14)
  assert.equal((await devices(next)).filter(d => !d.revoked).length, 2)
  assert.deepEqual((await fake.device().recoveryWrap({ sheet, words })).devices.length, 2, 'the words still work')
})

test('wrong words, words of nobody, and the sheet of another account or server', async () => {
  const fake = createFake()
  const next = fake.device()
  const { sheet, words } = fake
  await refused(next.recoveryWrap({ sheet, words: words.slice(1) }), 'wrongWords')
  await refused(next.recoveryWrap({ sheet, words: [...words.slice(0, 23), 'nonsense'] }), 'wrongWords')
  await refused(next.recoveryWrap({ sheet, words: [...Array(23).fill('zoo'), 'vote'] }), 'keyNotAccepted')
  await refused(next.recoveryWrap({ sheet: { ...sheet, accountId: '10111213-1415-1617-1819-1a1b1c1d1e1f' }, words }), 'keyNotAccepted')
  await refused(next.recoveryWrap({ sheet: { ...sheet, spki: 'A'.repeat(43) }, words }), 'serverMismatch')
  await refused(next.recoveryWrap({ words }), 'notRequest')
  await refused(next.recoveryDevice({ ...NEW, revoke: [] }), 'outOfTurn')
})

test('recovery: a lost answer, another list in the meantime, and a repeat that ends no login', async () => {
  const fake = createFake()
  const next = fake.device()
  const { sheet, words } = fake
  await next.recoveryWrap({ sheet, words })
  await fake.port.deviceRevoke({ ids: ['3'.repeat(32)] })
  await refused(next.recoveryDevice({ ...NEW, revoke: [] }), 'stateMismatch')
  assert.ok(await fake.port.sessionGet(), 'nothing was written')
  await next.recoveryWrap({ sheet, words })
  fake.loseAnswer('recoveryDevice', { ran: true })
  await refused(next.recoveryDevice({ ...NEW, revoke: [] }), 'notKnown')
  await next.login(NEW)
  assert.deepEqual(await next.recoveryDevice({ ...NEW, revoke: [] }), DONE)
  assert.ok(await next.sessionGet())
  assert.equal((await devices(next)).length, 4)
})

test('recovery of a suspended account shows its devices and changes nothing', async () => {
  const fake = createFake()
  const next = fake.device()
  fake.suspend(true)
  assert.equal((await next.recoveryWrap(({ sheet: fake.sheet, words: fake.words }))).devices.length, 3)
  await refused(next.recoveryDevice({ ...NEW, revoke: [] }), 'accountSuspended')
  fake.suspend(false)
  fake.edge(false)
  await refused(next.recoveryDevice({ ...NEW, revoke: [] }), 'edgeUnreachable')
  assert.equal(fake.password, 'sample password')
})

test('revoke has 0 to 16 ids, none twice, and leaves room for the new device', async () => {
  const data = exampleData()
  data.devices.push(...Array.from({ length: 15 }, (_, i) => ({ id: String(i).padStart(32, '0'), name: 'x', created: 1, kind: 1 })))
  const fake = createFake({ data })
  const next = fake.device()
  const { devices: listed } = await next.recoveryWrap({ sheet: fake.sheet, words: fake.words })
  const ids = listed.map(d => d.id)
  for (const revoke of [[...ids, 'f'.repeat(32)], [ids[0], ids[0]], ['x'], null, ['f'.repeat(32)]]) {
    await refused(next.recoveryDevice({ ...NEW, revoke }), 'notRequest')
  }
  await refused(next.recoveryDevice({ ...NEW, revoke: [] }), 'tooManyDevices')
  assert.deepEqual(await next.recoveryDevice({ ...NEW, revoke: ids }), DONE)
})

test('an invite changes nothing in an account that exists', async () => {
  const fake = createFake()
  const stranger = fake.device()
  await refused(stranger.enrolAccount({ words: await toWords(fake, stranger), ...NEW }), 'inviteUsed')
  await refused(stranger.enrolActivate(), 'keyNotAccepted')
  assert.equal(fake.password, 'sample password')
  assert.equal((await devices(fake.port)).length, 3)
})
