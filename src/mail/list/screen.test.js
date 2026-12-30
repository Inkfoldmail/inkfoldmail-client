import test from 'node:test'
import assert from 'node:assert/strict'
import { createFake } from '../../fake/fake.js'
import { news } from '../../fake/testing.js'
import { actionFor, formFor, pane, startAll } from '../../app/registry.js'
import { change, forget, state } from '../../app/state.js'
import { html } from '../../ui/html.js'

globalThis.matchMedia = () => ({ matches: false })
globalThis.innerWidth = 1440
globalThis.document = { addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] }
await import('./screen.js')

const { runUndo } = await import('../../ui/dialog.js')
/** The line at the foot of the window. */
const notice = { innerHTML: '', querySelectorAll: () => [] }
const said = () => notice.innerHTML.replace(/<button.*?<\/button>/g, ' [button]').replace(/<[^>]*>/g, '')

const draw = above => String(pane('mail.list')(above))
const settle = async () => { for (let i = 0; i < 40; i++) await news() }

/** Another view is on the screen while the letters come, because Node has no window to draw them in. */
async function begin(fake) {
  startAll(fake.port)
  change({ view: 'mail', folder: 'Inbox', me: await fake.port.sessionGet(), mailboxes: (await fake.port.mailboxGet({ ids: null })).list })
  draw()
  change({ view: 'contacts' })
  await settle()
  change({ view: 'mail' })
}
const look = async folder => {
  change({ view: 'mail', folder, letter: null })
  draw()
  change({ view: 'contacts' })
  await settle()
  change({ view: 'mail' })
}

test.before(async () => {
  // `refresh` of the frame needs a window; the store asks for it through `loadNavigation`.
  const element = () => new Proxy(function () {}, { get: (_, key) => key === Symbol.toPrimitive ? () => '' : key === Symbol.iterator ? () => [][Symbol.iterator]() : element(), apply: () => element(), set: () => true })
  globalThis.document = { ...globalThis.document, body: {}, activeElement: null, querySelector: s => s === '#notice' ? notice : s === '.mails' || s === '.people' || s === '.timeline' ? null : element() }
  globalThis.history = { replaceState() {} }
  const fake = createFake()
  await fake.port.encryptedEmailSet({ update: { eB: { 'keywords/$seen': true } } })
  fake.deliver({ from: { name: '<b>Eve</b>', address: 'eve@example.org' }, subject: '<img src=x onerror=alert(1)>', text: '"><script>' })
  fake.deliver({ from: { name: 'Mallory', address: 'm@example.org' }, subject: 'Hidden', text: 'Hidden', outcome: 'listFails' })
  await begin(fake)
})

test('the list says which letters it shows, and opens the first one beside a reader', () => {
  const out = draw()
  assert.equal(state.list.length, 13)
  assert.equal(state.letter, state.list[0])
  assert.ok(Object.isFrozen(state.list))
  assert.equal(out.match(/class="row/g).length, 13)
  assert.equal(out.match(/aria-current="true"/g).length, 1)
})

test('hostile text in a list is text', () => {
  const out = draw()
  assert.ok(out.includes('&lt;img src=x onerror=alert(1)&gt;') && out.includes('&lt;b&gt;Eve'))
  assert.doesNotMatch(out, /<img src=x|<script|<b>Eve/)
})

test('a letter that failed its check stays in the list and says so', () => {
  const out = draw()
  assert.match(out, /This letter failed its check/)
  assert.doesNotMatch(out, /Hidden|Mallory/)
})

test('rows of another card stand first in the list, and no empty place beside them', async () => {
  await look('Sent')
  const above = html`<div class="row">${'<waits>'}</div>`, out = draw(above)
  assert.match(out, /<div class="scroll mails"[^>]*><div class="row">&lt;waits&gt;<\/div><div class="row/)
  assert.match(out, /Re: Studio tour/)
  await look('Spam')
  assert.match(draw(), /No unwanted mail/)
  const alone = draw(above)
  assert.match(alone, /&lt;waits&gt;/)
  assert.doesNotMatch(alone, /class="empty"/)
  assert.doesNotMatch(draw('<div class="row">x</div>'), /<div class="row">x/, 'a text is not markup')
})

test('beside rows of another card no letter opens by itself', async () => {
  await look('Sent')
  change({ letter: null })
  draw(html`<div class="row"></div>`)
  assert.equal(state.letter, null)
})

test('after the session has ended the list holds no letter, and no news come any more', async () => {
  let closed = 0
  const fake = createFake(), { newsOpen } = fake.port
  await begin({ port: { ...fake.port, newsOpen: async args => { const { close } = await newsOpen(args); return { close() { closed++; close() } } } } })
  assert.equal(closed, 0)
  forget()
  assert.equal(closed, 1)
  const out = draw()
  assert.deepEqual(state.list, [])
  assert.doesNotMatch(out, /class="row|Kyoto/)
})

/** A new session with the Inbox on the screen. `wrap` changes the port. */
async function session(wrap = () => ({})) {
  forget()
  const fake = createFake(), calls = []
  const port = Object.fromEntries(Object.entries({ ...fake.port, ...wrap(fake) }).map(([name, run]) => [name, args => { calls.push(name); return run(args) }]))
  change({ query: '', only: '', letter: null })
  await begin({ port })
  notice.innerHTML = ''
  draw()
  return { fake, calls }
}
/** Presses a button and waits for what follows. Another view is on the screen meanwhile, as in `begin`. */
async function press(name, value) {
  change({ view: 'contacts' })
  actionFor(name).run(value)
  draw() // as the window does after each button
  await settle()
  change({ view: 'mail' })
  return draw()
}
const row = (out, id) => out.split('<div class="row').find(part => part.includes(`:${id}"`))
const isUnreadRow = (out, id) => /^ [^"]*unread/.test(row(out, id))

test('nothing is asked and no news are opened before the folders are there', async () => {
  forget()
  const fake = createFake(), calls = []
  change({ view: 'mail', folder: 'Inbox', query: '', letter: null, mailboxes: [] })
  startAll(Object.fromEntries(Object.entries(fake.port).map(([name, run]) => [name, args => { calls.push(name); return run(args) }])))
  draw()
  change({ query: 'kyoto' })
  draw()
  await settle()
  assert.deepEqual(calls, [])
})

test('a star, and read and unread, are said and can be taken back', async () => {
  await session()
  const [first] = state.list
  let out = await press('star', first)
  assert.match(row(out, first), /Remove star/)
  assert.equal(said(), '')
  assert.doesNotMatch(row(await press('star', first), first), /Remove star/)
  const was = isUnreadRow(draw(), first)
  out = await press('unread')
  assert.equal(isUnreadRow(out, first), !was)
  assert.equal(said(), (was ? 'Marked as read' : 'Marked unread') + ' [button]')
  change({ view: 'contacts' })
  runUndo()
  await settle()
  change({ view: 'mail' })
  assert.equal(isUnreadRow(draw(), first), was)
  assert.equal(said(), '')
})

test('a move and a label are said, and a move leaves the letter', async () => {
  await session()
  const [first, second] = state.list
  change({ letter: first })
  let out = await press('move', 'Archive')
  assert.ok(!state.list.includes(first) && !out.includes(`read:${first}"`))
  assert.equal(said(), 'Moved to Archive [button]')
  await look('Archive')
  draw()
  assert.ok(state.list.includes(first))
  await look('Inbox')
  draw()
  change({ letter: second })
  const { id } = state.mailboxes.find(box => box.name === 'Family') ?? state.mailboxes.find(box => box.role === null)
  await press('assign', id)
  assert.equal(said(), `Labeled ${state.mailboxes.find(box => box.id === id).name} [button]`)
})

test('choosing: all and none, one and not, and "Mark read" makes read', async () => {
  await session()
  let out = await press('beginBatch')
  assert.match(out, /0 selected/)
  out = await press('all')
  assert.match(out, /11 selected/)
  assert.match(out, /Deselect all/)
  assert.match(await press('all'), /0 selected/)
  const [first, second] = state.list
  await press('toggle', first)
  await press('toggle', second)
  assert.match(await press('toggle', second), /1 selected/)
  await press('all')
  out = await press('batch', 'read')
  assert.doesNotMatch(out, /class="row [^"]*unread|class="batch"/)
  assert.equal(said(), '11 letters updated [button]')
  await press('beginBatch')
  await press('batch', 'read')
  assert.equal(said(), 'Choose at least one letter')
  await press('toggle', first)
  await press('batch', 'Trash')
  assert.equal(said(), '1 letter updated [button]')
  assert.ok(!state.list.includes(first))
  await press('beginBatch')
  assert.doesNotMatch(await press('endBatch'), /class="batch"/)
})

test('a refusal and a lost answer are said as what they are', async () => {
  const { fake } = await session()
  const [first] = state.list
  fake.refuse('encryptedEmailSet', 'rateLimit', { retryAfter: 5 })
  await press('star', first)
  assert.equal(said(), 'Your server refused the change')
  fake.loseAnswer('encryptedEmailSet', { ran: false })
  assert.doesNotMatch(row(await press('star', first), first), /Remove star/)
  assert.equal(said(), 'No answer from your server. The change may not be saved')
})

test('an error that is no answer of the server is said, and nothing of the change stays', async t => {
  const reports = []
  globalThis.reportError = e => reports.push(e.message)
  t.after(() => { delete globalThis.reportError })
  await session(() => ({ encryptedEmailSet: async () => { throw new Error('a bug') } }))
  const [first] = state.list
  assert.doesNotMatch(row(await press('star', first), first), /Remove star/)
  assert.equal(said(), 'No answer from your server. The change may not be saved')
  assert.deepEqual(reports, ['a bug'])
})

test('a change that ran on a server that no longer knows the changes is said, without a way back', async () => {
  const { fake } = await session()
  change({ letter: state.list[0] })
  fake.refuse('encryptedEmailChanges', 'cannotCalculateChanges')
  await press('move', 'Archive')
  assert.equal(said(), 'Moved to Archive')
})

test('an answer that comes after the end of the session is not said and changes nothing', async () => {
  const { fake } = await session()
  change({ view: 'contacts' })
  actionFor('batch').run('read')
  notice.innerHTML = ''
  change({ letter: state.list[0] })
  actionFor('move').run('Archive')
  actionFor('check').run()
  forget()
  await settle()
  assert.equal(said(), '')
  assert.deepEqual([state.mailboxes, state.counts], [[], {}])
  assert.ok(fake)
})

test('"Check mail" says that the mail is up to date only after the folders and numbers came', async () => {
  const { fake, calls } = await session()
  calls.length = 0
  await press('check')
  assert.equal(said(), 'Your mail is up to date')
  assert.ok(calls.includes('mailboxGet') && calls.includes('encryptedEmailQuery'))
  notice.innerHTML = ''
  fake.refuse('mailboxGet', 'rateLimit', { retryAfter: 5 })
  assert.match(await press('check'), /Your letters could not be loaded/)
  assert.equal(said(), '')
})

test('filters, and a new label', async () => {
  const { fake } = await session()
  await press('filter', 'unread')
  assert.equal(state.only, 'unread')
  assert.equal(state.list.length, 5)
  await press('filter', 'all')
  assert.equal(state.only, '')
  assert.equal(state.list.length, 11)
  const button = { disabled: false }, form = { querySelector: () => button, isConnected: false }
  change({ view: 'contacts' })
  await formFor('labelForm')({ name: ' Bills ' }, form)
  assert.equal(said(), 'Label created')
  assert.ok(state.mailboxes.some(box => box.name === 'Bills'))
  fake.refuse('mailboxSet', 'rateLimit', { retryAfter: 5 })
  await formFor('labelForm')({ name: 'Taxes' }, form)
  assert.equal(said(), 'Your server refused the label')
  assert.equal(button.disabled, false)
  await settle()
  change({ view: 'mail' })
})

test('characters that turn the direction of a name, and other control characters, are shown as a mark', async () => {
  const { fake } = await session()
  fake.deliver({ from: { name: '\u202emoc.elpmaxe@oec', address: 'eve@example.org' }, subject: 'a\u2066b\u0007c', text: 'x\u202dy' })
  change({ view: 'contacts' })
  await settle()
  change({ view: 'mail' })
  const out = draw()
  assert.ok(out.includes('\ufffdmoc.elpmaxe@oec') && out.includes('a\ufffdb\ufffdc') && out.includes('x\ufffdy'))
  assert.doesNotMatch(out, /[\u202a-\u202e\u2066-\u2069\u0007]/)
})
