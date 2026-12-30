import test from 'node:test'
import assert from 'node:assert/strict'
import { createFake } from '../../fake/fake.js'
import { sample } from '../../fake/sample.js'
import { PortError } from '../../port/port.js'
import { news } from '../../fake/testing.js'
import { change, state } from '../../app/state.js'
import { boxOf, createStore } from './store.js'

const stores = []
test.afterEach(() => { for (const store of stores.splice(0)) store.end() })

/** Waits until everything has settled that this began: calls, news, and what follows from them. */
const settle = async () => { for (let i = 0; i < 40; i++) await news() }

/** An app of the member that shows a list. `calls` has every call of its port; `wrap` changes the port. */
async function open(options, look = {}, wrap = () => ({})) {
  const fake = createFake(options), calls = [], seen = { drawn: 0 }
  const port = Object.fromEntries(Object.entries({ ...fake.port, ...wrap(fake) }).map(([name, run]) => [name, args => { calls.push([name, args]); return run(args) }]))
  change({ view: 'mail', folder: 'Inbox', query: '', only: '', letter: null, mailboxes: [], me: { name: '', address: '' } })
  const store = createStore(port, {
    changed() { seen.drawn++; store.ensure() },
    async navigate() { change({ me: await port.sessionGet(), mailboxes: (await port.mailboxGet({ ids: null })).list }) },
  })
  stores.push(store)
  store.connect()
  await settle()
  if (Object.keys(look).length) await show(store, look)
  return { fake, store, calls, seen, sets: () => calls.filter(([name]) => name === 'encryptedEmailSet').map(([, args]) => args) }
}
async function show(store, look) {
  change({ query: '', only: '', ...look })
  store.ensure()
  await settle()
}
const label = name => state.mailboxes.find(box => box.name === name).id
const subjects = store => store.rows().map(l => l.subject)
const byName = (store, subject) => store.rows().find(l => l.subject === subject)
const ids = store => store.rows().map(l => l.id)

/** An account with this many letters in the Inbox, one an hour unless `perHour` says more; the last one is the newest. */
const many = (count, perHour = 1) => {
  const data = sample(), [first] = data.letters
  return { data: { ...data, letters: Array.from({ length: count }, (_, i) => ({
    ...first, n: i + 1, mailboxes: [1], keywords: [], subject: `Letter ${i + 1}`, receivedHour: 400_000 + Math.floor(i / perHour), date: (400_000 + Math.floor(i / perHour)) * 3600,
  })) } }
}

test('each folder and label has its letters, newest first, and Trash stays out of Starred and the labels', async () => {
  const { store } = await open()
  assert.deepEqual(subjects(store).slice(0, 5), ['A weekend in Kyoto', 'Design review notes', 'Coffee this Saturday?', 'Launch timeline', 'Postcards from Lisbon'])
  assert.equal(subjects(store).length, 11)
  for (const [folder, want] of [['Archive', ['Travel dates']], ['Sent', ['Re: Studio tour']], ['Trash', ['Old address']], ['Spam', []], ['Snoozed', []],
    ['Starred', ['Design review notes', 'Postcards from Lisbon', 'Studio plans']], [label('Travel'), ['A weekend in Kyoto', 'Postcards from Lisbon', 'Kyoto food guide', 'Travel dates']]]) {
    await show(store, { folder })
    assert.deepEqual(subjects(store), want, folder)
  }
  await show(store, { folder: label('Personal') })
  assert.ok(!subjects(store).includes('Old address'), 'a letter in the Trash keeps its label and is not in the label\'s list')
})

test('unread and starred: the open letter stays among the unread after it was read', async () => {
  const { store } = await open({}, { only: 'unread' })
  assert.equal(store.rows().length, 5)
  const { id } = store.rows()[0]
  await store.mark([id], '$seen', true)
  assert.equal(store.rows(id).length, 5)
  assert.equal(store.rows().length, 4)
  await show(store, { only: 'starred' })
  assert.equal(store.rows().length, 3)
})

test('a search looks through every folder, by name, address, subject and words', async () => {
  const { store } = await open({}, { query: 'hana kyoto' })
  assert.deepEqual(subjects(store), ['A weekend in Kyoto'])
  await show(store, { query: 'OLD address' })
  assert.deepEqual(subjects(store), ['Old address'])
  await show(store, { query: 'zzz' })
  assert.deepEqual(subjects(store), [])
})

test('a change of another device appears: a star, a move, a new letter, a new label', async () => {
  const { fake, store } = await open()
  const other = fake.device('2'.repeat(32)), [first, second] = ids(store), archive = boxOf('Archive').id, inbox = boxOf('Inbox').id
  await other.encryptedEmailSet({ update: { [first]: { 'keywords/$flagged': true }, [second]: { ['mailboxIds/' + inbox]: null, ['mailboxIds/' + archive]: true } } })
  await other.mailboxSet({ create: { a: { name: 'Bills' } } })
  const fresh = fake.deliver({ from: { name: 'Mia', address: 'mia@example.org' }, subject: 'Hello', text: 'Hi' })
  await settle()
  assert.equal(store.find(first).keywords.$flagged, true)
  assert.ok(!ids(store).includes(second))
  assert.equal(ids(store)[0], fresh)
  assert.ok(label('Bills'))
  await show(store, { folder: 'Archive' })
  assert.deepEqual(ids(store).includes(second), true)
})

test('more changes than one answer holds all arrive', async () => {
  const { fake, store, calls } = await open(many(300), {}, ({ port }) => ({ encryptedEmailChanges: args => port.encryptedEmailChanges({ ...args, maxChanges: 100 }) }))
  const other = fake.device('2'.repeat(32)), shown = ids(store)
  await other.encryptedEmailSet({ update: Object.fromEntries(shown.map(id => [id, { 'keywords/$seen': true }])) })
  await settle()
  assert.equal(store.rows().length, 256)
  assert.ok(store.rows().every(l => l.keywords.$seen))
  assert.equal(calls.filter(([name]) => name === 'encryptedEmailChanges').length >= 3, true)
})

test('a server that no longer knows the changes: the list is loaded again', async () => {
  const { fake, store } = await open()
  const [first] = ids(store)
  fake.refuse('encryptedEmailChanges', 'cannotCalculateChanges')
  await fake.device('2'.repeat(32)).encryptedEmailSet({ update: { [first]: { 'keywords/$flagged': true } } })
  await settle()
  assert.equal(store.rows().length, 11)
  assert.equal(store.find(first).keywords.$flagged, true)
})

test('a list of more than 256 comes page by page, without a gap and without a double', async () => {
  const { store, calls } = await open(many(600))
  assert.equal(store.rows().length, 256)
  store.more()
  store.more()
  await settle()
  assert.ok(store.rows().length > 256 && store.rows().length < 600)
  for (let i = 0; i < 3; i++) { store.more(); await settle() }
  assert.deepEqual(subjects(store), Array.from({ length: 600 }, (_, i) => `Letter ${600 - i}`))
  for (const [name, args] of calls) if (name === 'encryptedEmailGet') assert.ok(args.ids.length <= 256)
})

test('an answer that would be too long for the server is asked for in halves', async () => {
  const { store } = await open(many(100), {}, ({ port }) => ({
    async encryptedEmailGet(args) {
      if (args.ids.length > 30) throw new PortError('requestTooLarge')
      return port.encryptedEmailGet(args)
    },
  }))
  assert.deepEqual([store.trouble, store.rows().length], [null, 100])
})

test('one hour with more letters than a page does not stop the list', async () => {
  const { store } = await open(many(700, 700))
  for (let i = 0; i < 4; i++) { store.more(); await settle() }
  assert.equal(store.rows().length, 700)
})

test('a letter that is known from elsewhere waits until the list has come so far', async () => {
  const { fake, store } = await open(many(300))
  await fake.device('2'.repeat(32)).encryptedEmailSet({ update: { e1: { 'keywords/$flagged': true } } })
  await settle()
  assert.ok(store.find('e1'))
  assert.ok(!ids(store).includes('e1'), 'it would stand below a gap')
})

test('a change shows at once, before the server has answered', async () => {
  const { store } = await open()
  const [first] = ids(store), answer = store.move([first], 'Archive')
  assert.ok(!ids(store).includes(first))
  const { done, problem } = await answer
  assert.deepEqual([done, problem], [[first], null])
})

test('a refused change is put back: the whole call, and one letter of it', async () => {
  const { fake, store } = await open()
  const [first, second] = ids(store)
  fake.refuse('encryptedEmailSet', 'rateLimit', { retryAfter: 5 })
  const answer = store.mark([first], '$flagged', true)
  assert.equal(store.find(first).keywords.$flagged, true)
  assert.deepEqual(await answer, { done: [], problem: 'rateLimit', undo: new Map() })
  assert.equal(store.find(first).keywords.$flagged, undefined)
  // The only mailbox of a letter that is taken away is refused for this letter alone.
  const all = Object.fromEntries(Object.keys(store.find(first).mailboxIds).map(id => ['mailboxIds/' + id, null]))
  const some = await store.update(new Map([[first, all], [second, { 'keywords/$seen': true }]]))
  assert.deepEqual([some.done, some.problem], [[second], 'invalidProperties'])
  assert.ok(ids(store).includes(first) && store.find(second).keywords.$seen)
})

test('after a lost answer the list shows what the server has, whether the change ran or not', async () => {
  for (const ran of [true, false]) {
    const { fake, store } = await open()
    const [first] = ids(store)
    fake.loseAnswer('encryptedEmailSet', { ran })
    const { done, problem } = await store.mark([first], '$flagged', true)
    assert.equal(problem, 'notKnown')
    assert.deepEqual(done, ran ? [first] : [])
    assert.equal(!!store.find(first).keywords.$flagged, ran)
    assert.equal(store.trouble, null)
  }
})

test('more than 256 at once is split, and the limit of the server wins', async () => {
  const { store, sets } = await open(many(600))
  for (let i = 0; i < 3; i++) { store.more(); await settle() }
  const { done } = await store.move(ids(store), 'Trash')
  assert.equal(done.length, 600)
  assert.deepEqual(sets().map(args => Object.keys(args.update).length), [256, 256, 88])
  assert.equal(store.rows().length, 0)
})

test('a server that takes fewer at once gets fewer', async () => {
  const { store, sets } = await open(many(150), {}, ({ port }) => ({ sessionGet: async () => ({ ...await port.sessionGet(), limits: { entries: 100 } }) }))
  store.more()
  await settle()
  assert.equal((await store.mark(ids(store), '$seen', true)).done.length, 150)
  assert.deepEqual(sets().map(args => Object.keys(args.update).length), [100, 50])
})

test('a part that is refused after the first one ran: only the rest is put back, and undo takes back only what ran', async () => {
  let part = 0
  const { store } = await open(many(300), {}, fake => ({
    encryptedEmailSet(args) {
      if (++part === 2) fake.refuse('encryptedEmailSet', 'serverUnavailable')
      return fake.port.encryptedEmailSet(args)
    },
  }))
  store.more()
  await settle()
  const { done, problem, undo } = await store.mark(ids(store), '$seen', true)
  assert.deepEqual([done.length, problem], [256, 'serverUnavailable'])
  assert.equal(store.rows().filter(l => l.keywords.$seen).length, 256)
  await store.update(undo)
  assert.equal(store.rows().filter(l => l.keywords.$seen).length, 0)
})

test('undo gives back the folder and what was read before', async () => {
  const { store } = await open()
  const before = store.rows(), marked = await store.mark(ids(store), '$seen', true)
  await store.update(marked.undo)
  assert.deepEqual(store.rows(), before)
  const moved = await store.move(ids(store), 'Trash')
  assert.equal(store.rows().length, 0)
  await store.update(moved.undo)
  assert.deepEqual(store.rows(), before)
})

test('a move leaves every other folder, also one that another device just chose, and keeps the label', async () => {
  const { fake, store } = await open()
  const [first] = ids(store), box = name => boxOf(name).id
  const other = fake.device('2'.repeat(32)).encryptedEmailSet({ update: { [first]: { ['mailboxIds/' + box('Inbox')]: null, ['mailboxIds/' + box('Trash')]: true } } })
  await store.move([first], 'Archive')
  await other
  await settle()
  assert.deepEqual(Object.keys(store.find(first).mailboxIds).sort(), [box('Archive'), label('Travel')].sort())
})

test('a new account has no Archive: the first letter that goes there makes it', async () => {
  const data = sample()
  const { store } = await open({ data: { ...data, mailboxes: [{ role: 'inbox', name: 'Inbox' }], letters: data.letters.slice(0, 2).map(l => ({ ...l, mailboxes: [1] })) } })
  assert.equal(boxOf('Archive'), undefined)
  const { done } = await store.move(ids(store).slice(0, 1), 'Archive')
  assert.equal(done.length, 1)
  assert.equal(boxOf('Archive').role, 'archive')
  assert.equal(store.rows().length, 1)
})

test('one label for a letter; a new label comes last, and a refusal says why', async () => {
  const { fake, store } = await open()
  const { id } = byName(store, 'A weekend in Kyoto')
  await store.label(id, label('Work'))
  assert.deepEqual(Object.keys(store.find(id).mailboxIds).sort(), [boxOf('Inbox').id, label('Work')].sort())
  assert.equal(await store.createLabel('Bills'), null)
  const sorted = state.mailboxes.toSorted((a, b) => a.sort - b.sort)
  assert.equal(sorted.at(-1).name, 'Bills')
  fake.loseAnswer('mailboxSet', { ran: false })
  assert.equal(await store.createLabel('Lost'), 'notKnown')
  for (let i = state.mailboxes.length; i < 256; i++) await fake.port.mailboxSet({ create: { a: { name: `L${i}` } } })
  assert.equal(await store.createLabel('One more'), 'overQuota')
})

test('no connection: the letters stay, a change is put back, and it catches up by itself', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  // The fake sends its news by the same timer, so time has to pass for it too.
  const pass = async (ms = 0) => { for (let i = 0; i < 40; i++) { t.mock.timers.tick(i ? 0 : ms); await new Promise(setImmediate) } }
  const fake = createFake()
  change({ view: 'mail', folder: 'Inbox', query: '', only: '', letter: null, mailboxes: [], me: { name: '', address: '' } })
  const store = createStore(fake.port, { changed() { store.ensure() }, async navigate() { change({ me: await fake.port.sessionGet(), mailboxes: (await fake.port.mailboxGet({ ids: null })).list }) } })
  stores.push(store)
  store.connect()
  await pass()
  const [first] = ids(store)
  fake.offline(true)
  await pass()
  assert.equal(store.trouble, 'notKnown')
  assert.equal(store.rows().length, 11)
  const { done, problem } = await store.mark([first], '$flagged', true)
  assert.deepEqual([done, problem], [[], 'notKnown'])
  assert.equal(store.find(first).keywords.$flagged, undefined)
  await pass(60_000)
  assert.equal(store.trouble, 'notKnown', 'still no connection')
  fake.offline(false)
  await fake.device('2'.repeat(32)).encryptedEmailSet({ update: { [first]: { 'keywords/$flagged': true } } })
  await pass(60_000)
  assert.equal(store.trouble, null)
  assert.equal(store.find(first).keywords.$flagged, true)
  // And the news come again.
  await fake.device('2'.repeat(32)).encryptedEmailSet({ update: { [first]: { 'keywords/$flagged': null } } })
  await pass()
  assert.equal(store.find(first).keywords.$flagged, undefined)
})

for (const news of [true, false]) test(`a first start without a connection says so, and the letters come by themselves, ${news ? 'with' : 'without'} news`, async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const pass = async (ms = 0) => { for (let i = 0; i < 40; i++) { t.mock.timers.tick(i ? 0 : ms); await new Promise(setImmediate) } }
  const fake = createFake()
  change({ view: 'mail', folder: 'Inbox', query: '', only: '', letter: null, mailboxes: [], me: { name: '', address: '' } })
  const store = createStore(fake.port, { changed() { store.ensure() }, async navigate() { change({ me: await fake.port.sessionGet(), mailboxes: (await fake.port.mailboxGet({ ids: null })).list }) } })
  stores.push(store)
  fake.offline(true)
  store.connect()
  await pass()
  assert.deepEqual([store.trouble, store.loaded], ['notKnown', false])
  fake.offline(false)
  if (!news) fake.refuse('newsOpen', 'notFound')
  await pass(2_000)
  assert.deepEqual([store.trouble, store.rows().length], [null, 11])
})

test('a mailbox that opens again after a suspension has its letters again', async () => {
  const { fake, store } = await open()
  fake.suspend(true)
  await store.connect()
  assert.equal(store.trouble, 'accountSuspended')
  store.ensure()
  await settle()
  assert.equal(store.trouble, 'accountSuspended')
  fake.suspend(false)
  change({ mailboxes: (await fake.port.mailboxGet({ ids: null })).list }) // C08's "Try again"
  store.ensure()
  await settle()
  assert.deepEqual([store.trouble, store.rows().length], [null, 11])
})

test('a refused change of many counts no letter that was already so', async () => {
  const { fake, store } = await open()
  fake.refuse('encryptedEmailSet', 'rateLimit', { retryAfter: 5 })
  const { done, problem } = await store.mark(ids(store), '$seen', true)
  assert.deepEqual([done, problem], [[], 'rateLimit'])
})

test('a list that cannot be loaded is not asked for again and again', async () => {
  const { fake, store, calls } = await open()
  fake.refuse('encryptedEmailQuery', 'rateLimit', { retryAfter: 60 })
  await show(store, { folder: 'Archive' })
  assert.deepEqual([store.trouble, store.loaded], ['rateLimit', false])
  assert.equal(calls.filter(([name]) => name === 'encryptedEmailQuery').length, 2)
  store.connect()
  await settle()
  assert.deepEqual([store.trouble, subjects(store)], [null, ['Travel dates']])
})

test('another tab that takes the news keeps them', async () => {
  const { fake, store, calls } = await open()
  await fake.port.newsOpen({ dataTypes: null, onChange() {} })
  await settle()
  assert.equal(calls.filter(([name]) => name === 'newsOpen').length, 1)
  assert.equal(store.trouble, null)
})

test('a server without news: the list works, and connecting again catches up', async () => {
  const fake = createFake()
  fake.capability('news', false)
  change({ folder: 'Inbox', query: '', only: '', mailboxes: [] })
  const store = createStore(fake.port, { changed() { store.ensure() }, async navigate() { change({ mailboxes: (await fake.port.mailboxGet({ ids: null })).list }) } })
  stores.push(store)
  change({ mailboxes: (await fake.port.mailboxGet({ ids: null })).list })
  await store.connect()
  await settle()
  assert.deepEqual([store.trouble, store.rows().length], [null, 11])
  fake.deliver({ from: { name: 'Mia', address: 'mia@example.org' }, subject: 'Hello', text: 'Hi' })
  await store.connect()
  assert.equal(store.rows().length, 12)
})

test('after the end of the session nothing is held, nothing is asked and nothing is drawn', async () => {
  const { store, calls, seen } = await open()
  const [first] = ids(store), late = store.mark(ids(store), '$seen', true)
  store.end()
  const before = [calls.length, seen.drawn]
  assert.equal((await late).problem, 'ended')
  await settle()
  assert.deepEqual([calls.length, seen.drawn], before)
  assert.equal(store.find(first), undefined)
  assert.deepEqual(store.rows(), [])
})

test('an error that is no answer of the server takes the change back, says that it is not known, and is reported', async t => {
  const reports = []
  globalThis.reportError = e => reports.push(e.message)
  t.after(() => { delete globalThis.reportError })
  let broken = true
  const breaks = (fake, name) => args => { if (broken) return Promise.reject(new Error('a bug in ' + name)); return fake.port[name](args) }
  const { store } = await open({}, {}, fake => ({ encryptedEmailSet: breaks(fake, 'encryptedEmailSet'), mailboxSet: breaks(fake, 'mailboxSet') }))
  const [first] = ids(store)
  const answer = store.mark([first], '$flagged', true)
  assert.equal(store.find(first).keywords.$flagged, true)
  assert.deepEqual(await answer, { done: [], problem: 'notKnown', undo: new Map() })
  assert.equal(store.find(first).keywords.$flagged, undefined)
  assert.equal(await store.createLabel('Bills'), 'notKnown')
  assert.deepEqual(reports, ['a bug in encryptedEmailSet', 'a bug in mailboxSet'])
  broken = false
  assert.deepEqual((await store.mark([first], '$flagged', true)).done, [first])
})

test('an error that is no answer of the server, while the letters are brought up to date, leaves no change and no rejection behind', async t => {
  const reports = []
  globalThis.reportError = e => reports.push(e.message)
  t.after(() => { delete globalThis.reportError })
  let broken = false
  const { store } = await open({}, {}, fake => ({ encryptedEmailChanges: args => broken ? Promise.reject(new Error('a bug')) : fake.port.encryptedEmailChanges(args) }))
  const [first] = ids(store)
  broken = true
  assert.deepEqual((await store.mark([first], '$flagged', true)).done, [first])
  await store.connect()
  assert.ok(store.trouble)
  assert.deepEqual(reports, ['a bug', 'a bug'])
  broken = false
  await store.connect()
  assert.equal(store.trouble, null)
})

for (const end of ['no news', 'news that ended with 1008']) test(`checking the mail asks for the folders again: ${end}`, async () => {
  const { fake, store } = await open()
  if (end === 'no news') { fake.capability('news', false); await store.connect() } else {
    const other = fake.port.newsOpen({ dataTypes: null, onChange() {} })
    await settle()
    ;(await other).close()
  }
  fake.deliver({ from: { name: 'Mia', address: 'mia@example.org' }, subject: 'Hello', text: 'Hi' })
  await fake.device('2'.repeat(32)).mailboxSet({ create: { new: { name: 'Bills', sort: 9 } } })
  await settle()
  assert.deepEqual([store.rows().length, state.mailboxes.some(box => box.name === 'Bills')], [11, false])
  await store.check()
  assert.deepEqual([store.rows().length, state.mailboxes.some(box => box.name === 'Bills'), store.trouble], [12, true, null])
})

test('a check whose folders do not come is trouble', async () => {
  const { fake, store } = await open()
  fake.refuse('mailboxGet', 'rateLimit', { retryAfter: 5 })
  await store.check()
  assert.equal(store.trouble, 'rateLimit')
})

test('a socket that closes at once is opened ever more slowly, up to 5 minutes, and soon again after one that stayed open', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  const pass = async ms => { for (let i = 0; i < 40; i++) { t.mock.timers.tick(i ? 0 : ms); await new Promise(setImmediate) } }
  const fake = createFake(), opened = []
  let close = null, atOnce = true
  const newsOpen = async ({ onClose }) => {
    opened.push(Date.now())
    close = onClose
    if (atOnce) queueMicrotask(() => onClose({ code: 1006 }))
    return { close() {} }
  }
  change({ view: 'mail', folder: 'Inbox', query: '', only: '', letter: null, mailboxes: (await fake.port.mailboxGet({ ids: null })).list })
  const store = createStore({ ...fake.port, newsOpen }, { changed() { store.ensure() }, async navigate() {} })
  stores.push(store)
  store.connect()
  await pass(0)
  assert.deepEqual([store.trouble, store.rows().length], [null, 11], 'the server answers, so the letters are there')
  for (let i = 0; i < 1300; i++) await pass(1000)
  const waits = opened.slice(1).map((at, i) => Math.round((at - opened[i]) / 1000))
  assert.deepEqual(waits.slice(0, 10), [2, 4, 8, 16, 32, 64, 128, 256, 300, 300])
  atOnce = false
  await pass(300_000)
  const before = opened.length
  await pass(60_000)
  close({ code: 1006 })
  await pass(0)
  await pass(2_000)
  assert.equal(opened.length, before + 1)
  close({ code: 1008 })
  await pass(0)
  await pass(600_000)
  assert.equal(opened.length, before + 1, 'news that the server ended are not opened again')
})

test('nothing is asked before the folders are there, also not for a search', async () => {
  const fake = createFake(), calls = []
  const port = Object.fromEntries(Object.entries(fake.port).map(([name, run]) => [name, args => { calls.push(name); return run(args) }]))
  change({ view: 'mail', folder: 'Inbox', query: 'kyoto', only: '', letter: null, mailboxes: [] })
  const store = createStore(port, { changed() { store.ensure() }, async navigate() {} })
  stores.push(store)
  store.ensure()
  store.more()
  await settle()
  assert.deepEqual([calls, store.loaded, store.rows()], [[], false, []])
  change({ mailboxes: (await fake.port.mailboxGet({ ids: null })).list })
  store.ensure()
  await settle()
  assert.ok(calls.includes('newsOpen') && store.rows().length > 0)
})

test('a change that ran on a server that no longer knows the changes counts as done, and there is no way back', async () => {
  const { fake, store } = await open()
  const [first, second] = ids(store)
  fake.refuse('encryptedEmailChanges', 'cannotCalculateChanges')
  assert.deepEqual(await store.mark([first, second], '$flagged', true), { done: [first, second], problem: null, undo: new Map() })
})

test('letters go only into folders', async () => {
  const { store, sets } = await open()
  const [first] = ids(store)
  for (const place of [label('Travel'), 'Snoozed', 'Starred', 'toString']) assert.deepEqual((await store.move([first], place)).done, [], place)
  assert.deepEqual([sets(), state.mailboxes.some(box => box.name === 'Snoozed')], [[], false])
})

test('a letter that was destroyed leaves the list', async () => {
  let gone = []
  const { store } = await open({}, {}, fake => ({ encryptedEmailChanges: async args => ({ ...await fake.port.encryptedEmailChanges(args), destroyed: gone }) }))
  const [first] = ids(store)
  gone = [first]
  await store.check()
  assert.deepEqual([store.rows().length, store.find(first)], [10, undefined])
})

test('an old socket is closed before a new one is opened, and one that opens after the end is closed', async () => {
  let open_ = 0, hold = null
  const { store } = await open({}, {}, fake => ({ newsOpen: async args => {
    await hold
    const { close } = await fake.port.newsOpen(args)
    open_++
    return { close() { open_--; close() } }
  } }))
  assert.equal(open_, 1)
  await store.connect()
  assert.equal(open_, 1)
  let go
  hold = new Promise(done => { go = done })
  const late = store.connect()
  await settle()
  store.end()
  go()
  await late
  assert.equal(open_, 0)
})
