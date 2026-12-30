import test from 'node:test'
import assert from 'node:assert/strict'
import { createFake } from '../../fake/fake.js'
import { news } from '../../fake/testing.js'
import { pane, startAll } from '../../app/registry.js'
import { change, forget, state } from '../../app/state.js'
import { html } from '../../ui/html.js'

globalThis.matchMedia = () => ({ matches: false })
globalThis.innerWidth = 1440
globalThis.document = { addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] }
await import('./screen.js')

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
  globalThis.document = { ...globalThis.document, body: {}, activeElement: null, querySelector: s => s === '.mails' || s === '.people' || s === '.timeline' ? null : element() }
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

test('a first start without a connection says so in the list', async () => {
  const fake = createFake()
  fake.offline(true)
  change({ view: 'contacts', folder: 'Inbox', letter: null, mailboxes: [] })
  startAll(fake.port)
  await settle()
  change({ view: 'mail' })
  const out = draw()
  forget() // it would try again
  assert.match(out, /No connection/)
  assert.match(out, /Try again/)
  assert.match(out, /aria-busy="false"/)
})
