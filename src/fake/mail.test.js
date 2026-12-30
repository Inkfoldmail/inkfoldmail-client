import test from 'node:test'
import assert from 'node:assert/strict'
import { createFake } from './fake.js'
import { idOf, numberOf } from './strict.js'
import { DONE, exampleData, news, refused } from './testing.js'

const example = change => {
  const data = exampleData()
  change?.(data)
  return createFake({ data })
}
const inbox = async port => (await port.encryptedEmailQuery({ filter: { inMailbox: 'm1' } })).ids
const letter = async (port, id) => (await port.encryptedEmailGet({ ids: [id] })).list[0]

test('ids and states have the text forms of SCR-053', () => {
  for (const [text, n] of [['s4K2', 4738], ['s91', 289], ['e7Q', 250], ['m1', 1], ['s0', 0]]) {
    assert.equal(numberOf(text), n)
    assert.equal(idOf(text[0], n), text)
  }
})

// --- Mailbox: the examples of ui-endpoints 10.1, with `name` where the server has `encName`, and without `accountId`

test('mailboxGet: the example', async () => {
  const { port } = example()
  assert.deepEqual(await port.mailboxGet({ ids: null }), {
    state: 's2',
    list: [{ id: 'm1', role: 'inbox', name: 'Inbox', parentId: null, sort: 0 }, { id: 'm2', role: 'junk', name: 'Spam', parentId: null, sort: 1 }],
    notFound: [],
  })
  assert.deepEqual((await port.mailboxGet({ ids: ['m2', 'm2', 'm9'] })).list.map(m => m.id), ['m2'])
  assert.deepEqual((await port.mailboxGet({ ids: ['m2', 'm9', 'm9'] })).notFound, ['m9'])
})

test('mailboxChanges: the example', async () => {
  const { port } = example()
  assert.deepEqual(await port.mailboxChanges({ sinceState: 's0' }),
    { oldState: 's0', newState: 's2', hasMoreChanges: false, created: ['m1', 'm2'], updated: [], destroyed: [] })
})

test('mailboxSet: the example', async () => {
  const { port } = example()
  const answer = await port.mailboxSet({ ifInState: 's2', create: { k1: { role: 'sent', name: 'Sent', sort: 2 } }, update: { m2: { sort: 9 } }, destroy: ['m1'] })
  assert.deepEqual(answer, {
    oldState: 's2', newState: 's4', created: { k1: { id: 'm3', parentId: null } }, notCreated: {},
    updated: { m2: null }, notUpdated: {}, destroyed: [], notDestroyed: { m1: { type: 'forbidden' } },
  })
  const { list } = await port.mailboxGet({ ids: null })
  assert.deepEqual(list.map(m => [m.id, m.name, m.sort]), [['m1', 'Inbox', 0], ['m2', 'Spam', 9], ['m3', 'Sent', 2]])
  await refused(port.mailboxSet({ ifInState: 's2', create: { k1: { name: 'Twice' } } }), 'stateMismatch')
  assert.equal((await port.mailboxGet({ ids: null })).list.length, 3)
})

test('mailboxSet: each error of an entry', async () => {
  const { port } = example(d => d.mailboxes.push({ role: null, name: 'A' }, { role: null, name: 'B', parentId: 'm3' }))
  const parent = { type: 'invalidProperties', properties: ['parentId'] }
  let answer = await port.mailboxSet({
    create: { a: { name: 'x', role: 'inbox' }, b: { name: 'x', parentId: 'm77' } },
    update: { m3: { parentId: 'm4' }, m4: { parentId: 'm77' }, m2: { name: 'Junk' }, m99: { sort: 1 } },
    destroy: ['m2', 'm3', 'm1', 'm99'],
  })
  assert.deepEqual(answer.notCreated, { a: { type: 'invalidProperties', properties: ['role'] }, b: parent })
  // `m2` and `m3` are also destroyed by this call, so their updates are not done
  assert.deepEqual(answer.notUpdated, { m2: { type: 'willDestroy' }, m3: { type: 'willDestroy' }, m4: parent, m99: { type: 'notFound' } })
  assert.deepEqual(answer.notDestroyed, { m2: { type: 'forbidden' }, m3: { type: 'mailboxHasChild' }, m1: { type: 'forbidden' }, m99: { type: 'notFound' } })
  answer = await port.mailboxSet({ update: { m3: { parentId: 'm4' } } })
  assert.deepEqual(answer.notUpdated, { m3: parent }, 'a circle')
  await port.encryptedEmailSet({ update: { e7Q: { 'mailboxIds/m4': true } } })
  assert.deepEqual((await port.mailboxSet({ destroy: ['m4'] })).notDestroyed, { m4: { type: 'mailboxHasEmail' } })
  await port.encryptedEmailSet({ update: { e7Q: { 'mailboxIds/m4': null } } })
  assert.deepEqual((await port.mailboxSet({ destroy: ['m4', 'm4'] })).destroyed, ['m4'])
  assert.deepEqual((await port.mailboxGet({ ids: ['m4'] })).notFound, ['m4'])
})

test('the 257th mailbox is overQuota', async () => {
  const { port } = example()
  const create = Object.fromEntries(Array.from({ length: 255 }, (_, i) => ['k' + String(i).padStart(3, '0'), { name: 'n' }]))
  const answer = await port.mailboxSet({ create })
  assert.equal(Object.keys(answer.created).length, 254)
  assert.deepEqual(answer.notCreated, { k254: { type: 'overQuota' } })
})

test('a patch that changes nothing succeeds and moves no state', async () => {
  const { port } = example()
  const answer = await port.mailboxSet({ update: { m2: { sort: 1 } } })
  assert.deepEqual([answer.updated, answer.oldState, answer.newState], [{ m2: null }, 's2', 's2'])
})

// --- Letters

test('encryptedEmailGet: the example, opened', async () => {
  const { port } = example()
  assert.deepEqual(await port.encryptedEmailGet({ ids: ['e7Q', 'e9'] }), {
    state: 's4K2',
    list: [{
      id: 'e7Q', mailboxIds: { m1: true }, keywords: { $seen: true }, receivedHour: 494112, sizeBucket: 2, threadId: null,
      stage: 1, check: 'notChecked',
      from: { name: 'Bob', address: 'bob@example.com' }, to: [{ name: 'Alice', address: 'alice@example.org' }], cc: [],
      subject: 'Hello', date: 1778803200, snippet: 'Hello Alice.', attachmentNames: [], spam: false,
    }],
    notFound: ['e9'],
  })
})

test('encryptedEmailQuery: the example of the unread number', async () => {
  const { port } = example(d => {
    d.letters = Array.from({ length: 20 }, (_, i) => ({ ...d.letters[0], n: i + 1, keywords: i < 3 ? ['$seen'] : [] }))
  })
  assert.deepEqual(await port.encryptedEmailQuery({ filter: { inMailbox: 'm1', notKeyword: '$seen' }, limit: 0, calculateTotal: true }),
    { queryState: 's4K2', canCalculateChanges: false, position: 0, ids: [], total: 17 })
})

test('encryptedEmailQuery filters, sorts and pages', async () => {
  const { port } = createFake()
  const all = await port.encryptedEmailQuery({})
  assert.deepEqual([all.ids[0], all.ids.at(-1), all.ids.length, all.limit, 'total' in all], ['eE', 'e1', 14, 256, false])
  const oldest = await port.encryptedEmailQuery({ sort: [{ property: 'receivedHour', isAscending: true }], position: 1, limit: 2 })
  assert.deepEqual([oldest.ids, oldest.position, 'limit' in oldest], [['e2', 'e3'], 1, false])
  assert.deepEqual((await port.encryptedEmailQuery({ filter: { hasKeyword: '$flagged' } })).ids, ['eD', 'eA', 'e7'])
  const hour = Date.UTC(2026, 3, 7, 12) / 3_600_000
  assert.deepEqual((await port.encryptedEmailQuery({ filter: { afterHour: hour, beforeHour: hour + 1 } })).ids, ['e9', 'e8', 'e7'])
  assert.deepEqual((await port.encryptedEmailQuery({ filter: { inMailbox: 'm99' } })).ids, [])
  assert.equal((await port.encryptedEmailQuery({ limit: 1000 })).limit, 256)
})

test('encryptedEmailSet: the example', async () => {
  const { port } = example(d => d.mailboxes.push({ role: null, name: 'Label' }))
  const answer = await port.encryptedEmailSet({
    update: { e7Q: { 'keywords/$flagged': true, 'mailboxIds/m1': null, 'mailboxIds/m3': true } }, destroy: ['e8', 'e9'],
  })
  assert.deepEqual(answer, {
    oldState: 's4K2', newState: 's4K3', updated: { e7Q: null }, notUpdated: {},
    destroyed: [], notDestroyed: { e8: { type: 'forbidden' }, e9: { type: 'notFound' } },
  })
  const { mailboxIds, keywords } = await letter(port, 'e7Q')
  assert.deepEqual([mailboxIds, keywords], [{ m3: true }, { $seen: true, $flagged: true }])
})

test('encryptedEmailSet: each error of an update, and the state', async () => {
  const { port } = example()
  const boxes = { type: 'invalidProperties', properties: ['mailboxIds'] }
  const answer = await port.encryptedEmailSet({ update: { e7Q: { 'mailboxIds/m1': null }, e8: { 'mailboxIds/m77': true }, e9: {} } })
  assert.deepEqual(answer.notUpdated, { e7Q: boxes, e8: boxes, e9: { type: 'notFound' } })
  assert.equal(answer.newState, 's4K2')
  assert.deepEqual((await port.encryptedEmailSet({ update: { e7Q: {} }, destroy: ['e7Q'] })).notUpdated, { e7Q: { type: 'willDestroy' } })
  await refused(port.encryptedEmailSet({ ifInState: 's4K1', update: { e7Q: { 'keywords/$seen': null } } }), 'stateMismatch')
  assert.deepEqual((await letter(port, 'e7Q')).keywords, { $seen: true })
})

test('encryptedEmailChanges: the form of the example, page by page', async () => {
  const { port } = example(d => { d.letterState = 4736 })
  await port.encryptedEmailSet({ update: { e7Q: { 'keywords/$flagged': true } } })
  await port.encryptedEmailSet({ update: { e7Q: { 'keywords/$flagged': null } } })
  // The example also has a destroyed letter; the server destroys none yet
  assert.deepEqual(await port.encryptedEmailChanges({ sinceState: 's4K0', maxChanges: 100 }),
    { oldState: 's4K0', newState: 's4K2', hasMoreChanges: false, created: [], updated: ['e7Q'], destroyed: [] })
  const first = await port.encryptedEmailChanges({ sinceState: 's0', maxChanges: 1 })
  assert.deepEqual([first.created, first.hasMoreChanges], [['e8'], true])
  // e7Q was made and then changed twice since that state: it is `created`, and in one list only
  assert.deepEqual(await port.encryptedEmailChanges({ sinceState: first.newState, maxChanges: 1 }),
    { oldState: 's8', newState: 's4K2', hasMoreChanges: false, created: ['e7Q'], updated: [], destroyed: [] })
  await refused(port.encryptedEmailChanges({ sinceState: 's4K3' }), 'cannotCalculateChanges')
  await refused(port.encryptedEmailChanges({ sinceState: 's0', maxChanges: 0 }), 'invalidArguments')
})

test('created and destroyed between two states is left out of the changes', async () => {
  const { port } = example()
  const { created } = await port.mailboxSet({ create: { k: { name: 'Short' } } })
  await port.mailboxSet({ destroy: [created.k.id] })
  assert.deepEqual(await port.mailboxChanges({ sinceState: 's2' }),
    { oldState: 's2', newState: 's4', hasMoreChanges: false, created: [], updated: [], destroyed: [] })
  assert.deepEqual((await port.mailboxChanges({ sinceState: 's3' })).destroyed, ['m3'])
})

// --- The three stages of ui-endpoints 10.7

const auth = { spf: 'pass', dkim: 'pass', dmarc: 'pass', tls: 'TLS 1.3' }
const deliver = (fake, more) => fake.deliver({ from: { name: 'Hana', address: 'hana@example.com' }, subject: 'Hi', text: 'Body', auth, ...more })

test('a good letter goes from stage 1 to stage 3 and stays checked on this device only', async () => {
  const fake = createFake()
  const id = deliver(fake, { html: '<p>Body</p>' })
  assert.deepEqual([(await letter(fake.port, id)).stage, (await letter(fake.port, id)).check], [1, 'notChecked'])
  const open = await fake.port.letterOpen({ id })
  assert.deepEqual([open.stage, open.check, open.text, open.html, open.auth, open.subject], [3, 'checked', 'Body', '<p>Body</p>', auth, 'Hi'])
  assert.equal((await letter(fake.port, id)).check, 'checked')
  assert.equal((await letter(fake.device('2'.repeat(32)), id)).check, 'notChecked')
})

test('a letter whose seal cannot be checked yet stops at stage 2 without its body', async () => {
  const fake = createFake()
  const id = deliver(fake, { outcome: 'cannotCheck' })
  const open = await fake.port.letterOpen({ id })
  assert.deepEqual([open.stage, open.check, open.text, open.html, open.auth, open.attachments, open.subject], [2, 'notChecked', null, null, null, null, 'Hi'])
})

test('a letter that failed shows no content, stays, and says at which stage', async () => {
  const fake = createFake()
  for (const [outcome, stage] of [['listFails', 1], ['bodyFails', 2]]) {
    const id = deliver(fake, { outcome })
    const open = await fake.port.letterOpen({ id })
    assert.deepEqual([open.stage, open.check, open.from, open.to, open.subject, open.snippet, open.text, open.auth, open.spam],
      [stage, 'failed', null, null, null, null, null, null, null])
    assert.equal((await letter(fake.port, id)).check, 'failed')
    assert.ok((await inbox(fake.port)).includes(id))
  }
})

test('a letter of a compromised epoch opens as not verified, without results', async () => {
  const fake = createFake()
  const open = await fake.port.letterOpen({ id: deliver(fake, { outcome: 'notVerified' }) })
  assert.deepEqual([open.stage, open.check, open.text, open.auth], [3, 'notVerified', 'Body', null])
})

test('attachments come only from a checked letter', async () => {
  const { port } = createFake()
  await refused(port.attachmentGet({ id: 'eD', attachmentId: '1' }), 'notChecked')
  const open = await port.letterOpen({ id: 'eD' })
  assert.deepEqual(open.attachments, [{ id: '1', name: 'Review notes.txt', type: 'text/plain', size: 46 }])
  const file = await port.attachmentGet({ id: 'eD', attachmentId: '1' })
  assert.equal(new TextDecoder().decode(file), 'Onboarding review\nKeep the introduction short.')
  await refused(port.attachmentGet({ id: 'eD', attachmentId: '2' }), 'notFound')
  await refused(port.letterOpen({ id: 'e99' }), 'notFound')
  await refused(port.letterOpen({ id: 'e99', force: true }), 'notRequest')
})

// --- News

test('newsOpen gives the states at once and after a change of another device', async () => {
  const fake = createFake()
  const heard = []
  const socket = await fake.port.newsOpen({ dataTypes: null, onChange: c => heard.push(c) })
  await news()
  assert.deepEqual(heard, [{ Mailbox: 'sA', EncryptedEmail: 'sE' }])
  await fake.device('2'.repeat(32)).encryptedEmailSet({ update: { eE: { 'keywords/$flagged': true } } })
  await news()
  assert.deepEqual(heard[1], { Mailbox: 'sA', EncryptedEmail: 'sF' })
  assert.deepEqual((await fake.port.encryptedEmailChanges({ sinceState: 'sE' })).updated, ['eE'])
  await fake.port.encryptedEmailSet({ update: { eE: { 'keywords/$flagged': true } } })
  await news()
  assert.equal(heard.length, 2, 'nothing changed')
  deliver(fake)
  socket.close()
  await news()
  assert.equal(heard.length, 2)
})

test('newsOpen: the types that were asked for, one socket for a device, and its end', async () => {
  const fake = createFake()
  const heard = [], codes = []
  const open = async dataTypes => {
    await fake.port.newsOpen({ dataTypes, onChange: c => heard.push(c), onClose: e => codes.push(e.code) })
    await news()
  }
  await open(['Mailbox', 'Unheard'])
  assert.deepEqual(heard, [{ Mailbox: 'sA' }])
  deliver(fake)
  await news()
  assert.equal(heard.length, 1)
  await open([])
  assert.deepEqual([heard.length, codes], [1, [1008]])
  await open(['EncryptedEmail'])
  await fake.port.logout()
  await news()
  assert.deepEqual(codes, [1008, 1008, 1008])
  await refused(open(null), 'signedOut')
  await fake.port.login({ password: fake.password })
  await open(null)
  fake.revoke()
  await news()
  assert.equal(codes.length, 4)
  await refused(fake.port.newsOpen({ onChange() {} }), 'deviceRevoked')
})

test('newsOpen needs dataTypes and takes no pushState', async () => {
  const { port } = createFake()
  await refused(port.newsOpen({ onChange() {} }), 'notRequest')
  await refused(port.newsOpen({ dataTypes: null, onChange() {}, pushState: 's1' }), 'notRequest')
})

// --- Strictness

test('unknown members, missing members and wrong forms are invalidArguments', async () => {
  const { port } = createFake()
  const wrong = {
    mailboxGet: [{}, { ids: null, properties: ['name'] }, { ids: 'm1' }, { ids: ['e1'] }, { ids: ['m0'] }, { ids: ['m01'] }, { ids: ['ma'] }, { ids: [1] }, null],
    mailboxChanges: [{}, { sinceState: 'm1' }, { sinceState: 's0', maxChanges: 1.5 }, { sinceState: 's0', upTo: 1 }],
    mailboxSet: [
      { create: { k: { name: 'x', encName: 'AQID' } } }, { create: { k: {} } }, { create: { k: { name: '' } } }, { create: { k: { name: 'x'.repeat(1025) } } },
      { create: { 'k 1': { name: 'x' } } }, { create: { k: { name: 'x', role: 'spam' } } }, { create: { k: { name: 'x', sort: -1 } } }, { create: { k: { name: 'x', sort: -0 } } },
      { create: null }, { update: { m1: { role: null } } }, { update: { m1: { name: null } } }, { destroy: ['x'] }, { onDestroyRemoveEmails: true },
    ],
    encryptedEmailQuery: [
      { filter: { text: 'Kyoto' } }, { filter: { hasKeyword: 'work' } }, { sort: [] }, { sort: [{ property: 'receivedHour' }] },
      { sort: [{ property: 'subject', isAscending: true }] }, { position: -1 }, { limit: -1 }, { calculateTotal: 1 }, { anchor: 'e1' },
    ],
    encryptedEmailGet: [{}, { ids: null }, { ids: ['m1'] }, { ids: [], properties: [] }],
    encryptedEmailChanges: [{ sinceState: 0 }],
    encryptedEmailSet: [
      { create: {} }, { update: { eE: { keywords: {} } } }, { update: { eE: { 'keywords/work': true } } }, { update: { eE: { 'keywords/$seen': false } } },
      { update: { eE: { 'mailboxIds/x': true } } }, { update: { eE: { threadHint: null } } },
    ],
  }
  for (const [name, cases] of Object.entries(wrong)) for (const args of cases) await refused(port[name](args), 'invalidArguments')
  assert.equal((await port.mailboxGet({ ids: null })).state, 'sA', 'nothing was written')
})

test('256 entries pass and 257 are requestTooLarge, over all three arguments', async () => {
  const { port } = createFake()
  const ids = (letter, n) => Array.from({ length: n }, (_, i) => idOf(letter, i + 1))
  assert.equal((await port.encryptedEmailGet({ ids: ids('e', 256) })).notFound.length, 242)
  await refused(port.encryptedEmailGet({ ids: ids('e', 257) }), 'requestTooLarge')
  await refused(port.mailboxGet({ ids: ids('m', 257) }), 'requestTooLarge')
  const update = Object.fromEntries(ids('e', 200).map(id => [id, { 'keywords/$seen': true }]))
  assert.equal(Object.keys((await port.encryptedEmailSet({ update, destroy: ids('e', 56) })).notDestroyed).length, 56)
  await refused(port.encryptedEmailSet({ update, destroy: ids('e', 57) }), 'requestTooLarge')
  await refused(port.mailboxSet({ create: { k: { name: 'x' } }, destroy: ids('m', 256) }), 'requestTooLarge')
  await refused(port.encryptedEmailSet({ update, destroy: ids('e', 57), extra: 1 }), 'requestTooLarge')
})

test('a request of 1,048,576 bytes is read and one byte more is refused', async () => {
  const { port } = createFake()
  // é has two bytes, so a count of characters would let twice as much pass
  const frame = '{"using":["urn:x-inkfoldmail:crypto"],"methodCalls":[["Mailbox/set",{"accountId":"00010203-0405-0607-0809-0a0b0c0d0e0f","create":{"k":{"name":""}}},"c0"]]}'.length
  const name = extra => 'é'.repeat(1000) + 'x'.repeat(1_048_576 - frame - 2000 + extra)
  await refused(port.mailboxSet({ create: { k: { name: name(0) } } }), 'invalidArguments')
  const e = await refused(port.mailboxSet({ create: { k: { name: name(1) } } }), 'limit')
  assert.equal(e.limit, 'maxSizeRequest')
})

test('a caller cannot change the server through an answer', async () => {
  const { port } = createFake()
  const first = await letter(port, 'eE')
  first.from.name = 'Changed'
  first.mailboxIds.m2 = true
  assert.equal((await letter(port, 'eE')).from.name, 'Hana Mori')
  assert.deepEqual((await letter(port, 'eE')).mailboxIds, { m1: true, m9: true })
})

test('a lost answer to a change: ifInState keeps a repeat from doing it twice', async () => {
  const fake = createFake()
  const create = () => fake.port.mailboxSet({ ifInState: 'sA', create: { k: { name: 'New' } } })
  fake.loseAnswer('mailboxSet', { ran: true })
  await refused(create(), 'notKnown')
  await refused(create(), 'stateMismatch')
  assert.deepEqual((await fake.port.mailboxChanges({ sinceState: 'sA' })).created, ['mB'])
})

// --- The sample account

test('the sample account has the prototype\'s letters and only reserved addresses', async () => {
  const { port } = createFake()
  const names = (await port.mailboxGet({ ids: null })).list.map(m => m.name)
  assert.deepEqual(names, ['Inbox', 'Sent', 'Drafts', 'Archive', 'Trash', 'Spam', 'Personal', 'Work', 'Travel', 'Keepsakes'])
  const { list } = await port.encryptedEmailGet({ ids: await inbox(port) })
  assert.deepEqual(list.slice(0, 5).map(l => l.subject),
    ['A weekend in Kyoto', 'Design review notes', 'Coffee this Saturday?', 'Launch timeline', 'Postcards from Lisbon'])
  assert.equal(list.length, 11)
  const everything = await port.encryptedEmailGet({ ids: (await port.encryptedEmailQuery({})).ids })
  for (const l of everything.list) for (const p of [l.from, ...l.to]) assert.match(p.address, /@example\.com$/)
})

test('the photo of the first letter is there when the page hands it in', async () => {
  const { sample } = await import('./sample.js')
  const fake = createFake({ data: sample({ photo: new Uint8Array(5000) }) })
  const open = await fake.port.letterOpen({ id: 'eE' })
  assert.deepEqual([open.attachments[0].name, open.sizeBucket], ['kyoto.webp', 1])
  assert.equal((await fake.port.attachmentGet({ id: 'eE', attachmentId: '1' })).length, 5000)
  assert.deepEqual(await fake.port.logout(), DONE)
})

test('changes page by page give every sample letter once', async () => {
  const { port } = createFake()
  const seen = []
  let state = 's0', page
  do {
    page = await port.encryptedEmailChanges({ sinceState: state, maxChanges: 5 })
    seen.push(...page.created)
    state = page.newState
  } while (page.hasMoreChanges)
  assert.deepEqual(seen, ['e1', 'e2', 'e3', 'e4', 'e5', 'e6', 'e7', 'e8', 'e9', 'eA', 'eB', 'eC', 'eD', 'eE'])
})

test('a broken connection closes the socket with another code than the server\'s', async () => {
  const fake = createFake()
  const heard = [], codes = []
  await fake.port.newsOpen({ dataTypes: null, onChange: c => heard.push(c), onClose: e => codes.push(e.code) })
  await news()
  fake.offline(true)
  deliver(fake)
  await news()
  assert.deepEqual([heard.length, codes], [1, [1006]])
})

test('news come after the call that caused them, never inside it', async () => {
  const fake = createFake()
  const order = []
  // Two layers of `await`, as a screen with a helper of its own has
  const helper = async name => { await (async () => fake.port[name](calls[name]))(); order.push(name) }
  const calls = {
    newsOpen: { dataTypes: null, onChange: () => order.push('news'), onClose: () => order.push('closed') },
    mailboxSet: { create: { k: { name: 'New' } } }, encryptedEmailSet: { update: { eE: { 'keywords/$flagged': true } } }, logout: {},
  }
  for (const name of Object.keys(calls)) { await helper(name); await news() }
  assert.deepEqual(order, ['newsOpen', 'news', 'mailboxSet', 'news', 'encryptedEmailSet', 'news', 'logout', 'closed'])
})

test('a list of more than 256 letters comes in pages', async () => {
  const { port } = example(d => {
    d.letters = Array.from({ length: 300 }, (_, i) => ({ ...d.letters[0], n: i + 1 }))
  })
  const first = await port.encryptedEmailQuery({ calculateTotal: true })
  assert.deepEqual([first.ids.length, first.limit, first.total, first.ids[0]], [256, 256, 300, idOf('e', 300)])
  assert.equal((await port.encryptedEmailQuery({ limit: 257 })).ids.length, 256)
  const second = await port.encryptedEmailQuery({ position: 256 })
  assert.equal(second.ids.length, 44)
  assert.equal(new Set([...first.ids, ...second.ids]).size, 300)
})

// --- Conversations: the example of ui-endpoints 10.6

const THREAD = 'ieN0b0QleQQv2NkzttKr_kLpO5oWaR20jDz9oNO7g5g'

test('threadGet: the example', async () => {
  const { port } = example(d => {
    d.letters[1].threadId = THREAD
    d.letters.push({ ...d.letters[1], n: numberOf('e7S') })
  })
  assert.deepEqual(await port.threadGet({ ids: [THREAD] }), { list: [{ id: THREAD, emailIds: ['e7Q', 'e7S'] }], notFound: [] })
  assert.equal((await letter(port, 'e7Q')).threadId, THREAD)
  const other = 'A'.repeat(43)
  assert.deepEqual(await port.threadGet({ ids: [other, other] }), { list: [], notFound: [other] })
})

test('threadGet has the oldest letter first, and only the newest 1,024', async () => {
  const { port } = example(d => {
    d.letters = Array.from({ length: 1025 }, (_, i) => ({ ...d.letters[0], n: i + 1, threadId: THREAD, receivedHour: i === 1024 ? 1 : 100 + i % 2 }))
  })
  const [{ emailIds }] = (await port.threadGet({ ids: [THREAD] })).list
  assert.deepEqual([emailIds.length, emailIds[0], emailIds[1], emailIds.at(-1)], [1024, 'e1', 'e3', idOf('e', 1024)])
})

test('threadGet refuses wrong forms', async () => {
  const { port } = example()
  for (const args of [{ ids: null }, {}, { ids: ['short'] }, { ids: [], accountId: 'x' }]) await refused(port.threadGet(args), 'invalidArguments')
  await refused(port.threadGet({ ids: Array(257).fill(THREAD) }), 'requestTooLarge')
})

test('a letter joins its conversation when a device has opened and checked it', async () => {
  const fake = example()
  const send = outcome => fake.deliver({ from: { name: 'Bob', address: 'bob@example.com' }, subject: 'Re: Hello', text: 'Yes.', threadId: THREAD, outcome })
  const good = send('good'), unsure = send('notVerified')
  assert.equal((await letter(fake.port, good)).threadId, null)
  const { state } = await fake.port.encryptedEmailGet({ ids: [] })
  await fake.port.letterOpen({ id: unsure })
  assert.equal((await fake.port.encryptedEmailGet({ ids: [] })).state, state)
  assert.equal((await fake.port.letterOpen({ id: good })).threadId, THREAD)
  assert.deepEqual((await fake.port.encryptedEmailChanges({ sinceState: state })).updated, [good])
  assert.deepEqual((await fake.port.threadGet({ ids: [THREAD] })).list, [{ id: THREAD, emailIds: [good] }])
  await fake.port.letterOpen({ id: good })
  assert.deepEqual((await fake.port.encryptedEmailChanges({ sinceState: state })).updated.length, 1)
})
