import test from 'node:test'
import assert from 'node:assert/strict'
import { createFake } from '../../fake/fake.js'
import { news } from '../../fake/testing.js'
import { actionFor, pane, startAll } from '../../app/registry.js'
import { change, forget, state } from '../../app/state.js'

// Node has no window. The screens are drawn by hand here, and everything that they ask of a window is answered with nothing.
const nothing = () => new Proxy(function () {}, { get: (_, key) => key === Symbol.toPrimitive ? () => '' : key === Symbol.iterator ? () => [][Symbol.iterator]() : nothing(), apply: () => nothing(), set: () => true })
globalThis.matchMedia = () => ({ matches: false })
globalThis.innerWidth = 1440
globalThis.history = { replaceState() {} }
globalThis.document = { addEventListener() {}, body: {}, activeElement: null, querySelectorAll: () => [], querySelector: s => /^\.(mails|people|timeline|reader)/.test(s) ? null : nothing() }
const lists = await import('../list/screen.js')
await import('./screen.js')
const store = () => lists.store

const settle = async () => { for (let i = 0; i < 40; i++) await news() }
const list = () => String(pane('mail.list')()), page = () => String(pane('mail.page')())
const read = id => actionFor('read').run(id)
const calls = []
const fake = createFake()
const seen = async id => (await fake.port.encryptedEmailGet({ ids: [id] })).list[0].keywords.$seen === true

test.before(async () => {
  await fake.port.encryptedEmailSet({ update: { eE: { 'keywords/$seen': null } } })
  const port = Object.fromEntries(Object.entries(fake.port).map(([name, run]) => [name, typeof run !== 'function' ? run : args => { calls.push([name, args]); return run(args) }]))
  startAll(port)
  change({ me: await fake.port.sessionGet(), mailboxes: (await fake.port.mailboxGet({ ids: null })).list })
  list()
  await settle()
})

test('the letter that the list opens is drawn, is asked for once, and stays unread', async () => {
  list()
  const id = state.list[0]
  assert.equal(state.letter, id)
  await settle()
  for (let i = 0; i < 3; i++) assert.match(page(), /class="copy"><p>/)
  await settle()
  assert.equal(calls.filter(([name, args]) => name === 'letterOpen' && args.id === id).length, 1)
  assert.equal(await seen(id), false)
})

test('opening a letter marks it as read in the list, in the numbers and on the server', async () => {
  const id = state.letter, before = state.counts.Inbox
  read(id)
  assert.equal(store().find(id).keywords.$seen, true, 'at once')
  await settle()
  assert.equal(await seen(id), true)
  assert.equal(state.counts.Inbox, before - 1)
  assert.equal(calls.filter(([name, args]) => name === 'letterOpen' && args.id === id).length, 1, 'it was open already')
  assert.match(page(), /aria-label="Mark unread"/)
})

test('a change of the list shows in the open letter', async () => {
  const id = state.letter
  assert.match(page(), new RegExp(`aria-label="Star message"[^>]*data-do="star:${id}"|data-do="star:${id}"[^>]*aria-label="Star message"`))
  actionFor('star').run(id)
  assert.match(page(), /Remove star/)
  await settle()
  assert.match(page(), /Remove star/)
})

test('a letter that is not in the list stays open, and can be changed', async () => {
  const archive = state.mailboxes.find(box => box.role === 'archive').id
  const id = (await fake.port.encryptedEmailQuery({ filter: { inMailbox: archive } })).ids[0]
  read(id)
  list()
  assert.equal(state.letter, id)
  await settle()
  assert.doesNotMatch(page(), /Opening|Checking|pager/)
  assert.ok(store().find(id))
})

test('a letter that did not open stays unread, and "Try again" opens it', async () => {
  const id = fake.deliver({ from: { name: 'Mia', address: 'mia@example.org' }, subject: 'Late', text: 'Hi there' })
  await settle()
  fake.offline(true)
  read(id)
  await settle()
  assert.match(page(), /could not be opened/)
  fake.offline(false)
  await settle()
  assert.equal(await seen(id), false)
  read(id)
  await settle()
  assert.match(page(), /Hi there/)
  assert.equal(await seen(id), true)
})

test('nothing of a letter stays after the session has ended', () => {
  forget()
  assert.doesNotMatch(page(), /Hi there|class="copy"/)
})
