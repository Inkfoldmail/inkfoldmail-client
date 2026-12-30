import test from 'node:test'
import assert from 'node:assert/strict'
import { createFake } from './fake.js'
import { DONE, exampleData, news, refused } from './testing.js'

const DAY = 86_400, GONE = { done: true, notRecorded: [] }
const [FIRST, SECOND, THIRD] = ['1', '2', '3'].map(c => c.repeat(32))
const sessions = async port => (await port.webSessions()).list
const entries = async (port, kind) => (await port.deviceGet({ ids: null })).list.filter(d => d.kind === kind)
const start = (fake, page, more = {}) =>
  page.webLogin({ login: 'jamie', password: fake.password, remember: true, way: 'device', ...more })

/** An account with web access, and a phone that logged in just now. */
async function ready() {
  const fake = createFake()
  await fake.port.login({ password: fake.password })
  await fake.port.webAccessSet({ on: true })
  return fake
}
/** The whole login of a browser with the phone. */
async function signIn(fake, page = fake.browser(), { remember = true, allow = remember } = {}) {
  const { picture } = await start(fake, page, { remember })
  await fake.port.webRequest({ picture })
  await fake.port.webApprove({ remember: allow })
  assert.deepEqual(await page.webCollect(), { state: 'signedIn', remembered: allow })
  return page
}
async function withWords(fake, page = fake.browser(), words = null, remember = true) {
  words ??= (await fake.port.webWordsMake()).words
  await start(fake, page, { way: 'words', remember })
  await page.webCollect({ words })
  return { page, words }
}

// --- Switching on and off (SCR-082, 1.8)

test('web access is off until an app switches it on, and that puts one web device in the list', async () => {
  const fake = createFake()
  assert.deepEqual(await fake.port.webAccess(), { on: false })
  assert.deepEqual(await fake.port.webAccessSet({ on: false }), GONE)
  await refused(start(fake, fake.browser()), 'loginFailed')
  await refused(fake.port.webWordsMake(), 'notFound')
  await refused(fake.port.webAccessSet({ on: true }), 'forbidden')
  await fake.port.login({ password: fake.password })
  fake.edge(false)
  await refused(fake.port.webAccessSet({ on: true }), 'edgeUnreachable')
  fake.edge(true)
  assert.deepEqual(await fake.port.webAccessSet({ on: true }), GONE)
  assert.deepEqual(await fake.port.webAccessSet({ on: true }), GONE)
  assert.deepEqual(await fake.port.webAccess(), { on: true })
  assert.equal((await entries(fake.port, 2)).length, 1)
  await refused(fake.port.webAccessSet({}), 'notRequest')
  await refused(fake.port.webAccessSet({ on: 1 }), 'notRequest')
})

test('switching off revokes the web device and every browser, ends every session and voids the words', async () => {
  const fake = await ready()
  const kept = await signIn(fake), once = await signIn(fake, undefined, { remember: false })
  const { words } = await withWords(fake)
  const open = fake.browser()
  await start(fake, open)
  assert.deepEqual(await fake.port.webAccessSet({ on: false }), GONE)
  for (const page of [kept, once]) await refused(page.sessionGet(), 'signedOut')
  await refused(open.webCollect(), 'keyNotAccepted')
  assert.deepEqual(await sessions(fake.port), [])
  for (const kind of [2, 3]) assert.ok((await entries(fake.port, kind)).every(d => d.revoked))
  await fake.port.webAccessSet({ on: true })
  await refused(withWords(fake, undefined, words), 'loginFailed')
})

// --- The login with a device (SCR-082, 1.6, 1.10 and 2.1)

test('a browser logs in: the picture, the confirmation, and then it is a device that stays signed in', async () => {
  const fake = await ready()
  const page = fake.browser()
  assert.deepEqual(await page.webBrowser(), { canRemember: true, known: false })
  await refused(page.webCollect(), 'outOfTurn')
  const { picture } = await start(fake, page)
  assert.match(picture, /^inkfoldmail-web:1:[A-Za-z0-9_-]{22}:[A-Za-z0-9_-]{43}$/)
  assert.equal(picture.length, 84)
  assert.deepEqual(await page.webCollect(), { state: 'waiting' })
  await refused(page.sessionGet(), 'signedOut')
  assert.deepEqual(await fake.port.webRequest({ picture }), { remember: true, known: false, time: fake.now })
  assert.deepEqual(await page.webCollect(), { state: 'waiting' }, 'looking confirms nothing')
  assert.deepEqual(await fake.port.webApprove({ remember: true }), DONE)
  assert.deepEqual(await page.webCollect(), { state: 'signedIn', remembered: true })
  assert.equal((await page.sessionGet()).name, 'jamie')
  assert.deepEqual(await page.webBrowser(), { canRemember: true, known: true })
  const [device] = await entries(fake.port, 3)
  assert.deepEqual(await sessions(page), [{ id: device.id, begun: fake.now, used: fake.now, remembered: true, resting: false, forWords: false, current: true }])
  assert.equal((await sessions(fake.port))[0].current, false)
  assert.ok((await fake.browser(device.id).sessionGet()).name, 'a reload or another tab needs no login')
  await refused(page.webCollect(), 'keyNotAccepted')
})

test('a wrong password, an unknown name, no web access and a suspended account look the same', async () => {
  const fake = await ready()
  const page = fake.browser()
  await refused(start(fake, page, { password: 'not it' }), 'loginFailed')
  await refused(start(fake, page, { login: 'nobody' }), 'loginFailed')
  await refused(start(fake, page, { way: 'words' }), 'loginFailed')
  await refused(page.webCollect(), 'outOfTurn')
  fake.suspend(true)
  await refused(start(fake, page), 'loginFailed')
})

test('web calls refuse wrong forms', async () => {
  const fake = await ready()
  const page = fake.browser()
  await refused(start(fake, page, { way: 'password' }), 'notRequest')
  await refused(start(fake, page, { remember: 1 }), 'notRequest')
  await refused(start(fake, page, { sessionKey: 'x' }), 'notRequest')
  await refused(fake.port.webEnd({ ids: [] }), 'notRequest')
  await refused(fake.port.webEnd({ ids: Array.from({ length: 17 }, (_, i) => String(i).padStart(32, '0')) }), 'notRequest')
  await refused(fake.port.webSessions({ all: true }), 'notRequest')
  await start(fake, page)
  await refused(page.webCollect({ words: ['zoo'] }), 'notRequest')
})

test('the app compares the picture and hands over nothing if it is another one', async () => {
  const fake = await ready()
  const page = fake.browser(), thief = fake.browser()
  const { picture: old } = await start(fake, thief)
  const { picture } = await start(fake, page)
  await refused(thief.webCollect(), 'keyNotAccepted')
  await refused(fake.port.webRequest({ picture: old }), 'wrongPicture')
  await refused(fake.port.webRequest({ picture: 'https://mail.example.org' }), 'wrongText')
  await refused(fake.port.webApprove({ remember: true }), 'outOfTurn')
  await refused(fake.port.webRefuse(), 'outOfTurn')
  await fake.port.webRequest({ picture })
  await start(fake, thief)
  await refused(fake.port.webApprove({ remember: true }), 'notFound')
  assert.deepEqual(await page.webCollect().catch(e => e.type), 'keyNotAccepted')
  assert.deepEqual(await entries(fake.port, 3), [])
})

test('a request ends after 5 minutes and when the app refuses it', async () => {
  const fake = await ready()
  const page = fake.browser()
  let { picture } = await start(fake, page)
  await fake.port.webRequest({ picture })
  assert.deepEqual(await fake.port.webRefuse(), DONE)
  await refused(page.webCollect(), 'keyNotAccepted')
  await refused(fake.port.webRequest({ picture }), 'notFound');
  ({ picture } = await start(fake, page))
  fake.advance(299)
  await fake.port.webRequest({ picture })
  fake.advance(1)
  await refused(fake.port.webApprove({ remember: true }), 'notFound')
  await refused(page.webCollect(), 'keyNotAccepted')
})

test('the app may turn "stay signed in" into "only this once", and never the other way', async () => {
  const fake = await ready()
  const page = await signIn(fake, undefined, { remember: true, allow: false })
  assert.deepEqual((await sessions(page)).map(s => [s.remembered, s.current]), [[false, true]])
  assert.deepEqual(await entries(fake.port, 3), [])
  const { picture } = await start(fake, fake.browser(), { remember: false })
  assert.equal((await fake.port.webRequest({ picture })).remember, false)
  await refused(fake.port.webApprove({ remember: true }), 'notRequest')
})

test('a browser that cannot store anything can only be forgotten', async () => {
  const fake = await ready()
  const page = fake.browser(null, { canRemember: false })
  assert.deepEqual(await page.webBrowser(), { canRemember: false, known: false })
  await refused(start(fake, page), 'notRequest')
  await signIn(fake, page, { remember: false })
})

test('a new browser in the list needs a fresh login of the app, the edge and a free place; "only this once" needs none', async () => {
  const data = exampleData()
  data.devices.push(...Array.from({ length: 13 }, (_, i) => ({ id: String(i).padStart(32, '0'), name: 'x', created: 1, kind: 1 })))
  const fake = createFake({ data })
  await fake.port.login({ password: fake.password })
  await fake.port.webAccessSet({ on: true })
  fake.advance(900)
  const page = fake.browser()
  const { picture } = await start(fake, page, { login: 'alice' })
  await fake.port.webRequest({ picture })
  const approve = remember => fake.port.webApprove({ remember })
  await refused(approve(true), 'forbidden')
  await fake.port.login({ password: fake.password })
  fake.edge(false)
  await refused(approve(true), 'edgeUnreachable')
  fake.edge(true)
  assert.deepEqual(await approve(true), DONE)
  await page.webCollect()
  const last = fake.browser()
  await fake.port.webRequest({ picture: (await start(fake, last, { login: 'alice' })).picture })
  await refused(approve(true), 'tooManyDevices')
  assert.deepEqual(await approve(false), DONE)
  assert.deepEqual(await last.webCollect(), { state: 'signedIn', remembered: false })
})

test('no place in the list: web access and web words are tooManyDevices', async () => {
  const data = exampleData()
  data.devices.push(...Array.from({ length: 15 }, (_, i) => ({ id: String(i).padStart(32, '0'), name: 'x', created: 1, kind: 1 })))
  const fake = createFake({ data })
  await fake.port.login({ password: fake.password })
  await refused(fake.port.webAccessSet({ on: true }), 'tooManyDevices')
  await fake.port.deviceRevoke({ ids: ['0'.repeat(32)] })
  await fake.port.webAccessSet({ on: true })
  await refused(fake.port.webWordsMake(), 'tooManyDevices')
})

test('a login whose answer is lost: the page logs in anew with the same entry', async () => {
  const fake = await ready()
  const page = fake.browser()
  await fake.port.webRequest({ picture: (await start(fake, page)).picture })
  await fake.port.webApprove({ remember: true })
  fake.loseAnswer('webCollect', { ran: true })
  await refused(page.webCollect(), 'notKnown')
  await refused(page.sessionGet(), 'signedOut')
  await signIn(fake, page)
  assert.equal((await entries(fake.port, 3)).length, 1)
})

test('a login that nobody collects leaves an entry that rests, and the next one takes it', async () => {
  const fake = await ready()
  const page = fake.browser()
  await fake.port.webRequest({ picture: (await start(fake, page)).picture })
  await fake.port.webApprove({ remember: true })
  fake.advance(300)
  await refused(page.webCollect(), 'keyNotAccepted')
  assert.deepEqual((await sessions(fake.port)).map(s => s.resting), [true])
  const { picture } = await start(fake, page)
  assert.equal((await fake.port.webRequest({ picture })).known, true)
  assert.deepEqual(await fake.port.webApprove({ remember: true }), DONE)
  await page.webCollect()
  assert.equal((await entries(fake.port, 3)).length, 1)
})

// --- The two forms and how they end (SCR-082, 1.7 and 1.10)

test('logout: the browser rests in every tab and comes back with the same id; the session that forgets is gone', async () => {
  const fake = await ready()
  const page = await signIn(fake), once = await signIn(fake, undefined, { remember: false })
  const { id } = (await sessions(page)).find(s => s.current)
  const tab = fake.browser(id)
  assert.deepEqual(await page.logout(), DONE)
  await refused(tab.sessionGet(), 'signedOut')
  assert.deepEqual((await page.webBrowser()).known, true)
  assert.deepEqual(await once.logout(), DONE)
  assert.deepEqual((await sessions(fake.port)).map(s => [s.id, s.resting]), [[id, true]])
  assert.equal((await entries(fake.port, 3))[0].revoked, false)
  await refused(fake.browser(id).sessionGet(), 'signedOut')
  await signIn(fake, page)
  assert.deepEqual((await sessions(page)).map(s => [s.id, s.resting]), [[id, false]])
})

test('30 days without a visit let a browser rest, and a visit counts anew', async () => {
  const fake = await ready()
  const page = await signIn(fake)
  fake.advance(29 * DAY)
  assert.ok(await page.sessionGet())
  fake.advance(30 * DAY - 1)
  assert.ok(await page.sessionGet())
  const used = fake.now
  fake.advance(30 * DAY)
  await refused(page.sessionGet(), 'signedOut')
  assert.deepEqual((await sessions(fake.port)).map(s => [s.resting, s.used]), [[true, used]])
})

test('a session that forgets ends after 30 minutes without use and after 12 hours', async () => {
  const fake = await ready()
  const page = await signIn(fake, undefined, { remember: false })
  fake.advance(1799)
  assert.ok(await page.sessionGet())
  fake.advance(1800)
  await refused(page.sessionGet(), 'signedOut')
  const busy = await signIn(fake, undefined, { remember: false }).catch(e => e)
  for (let i = 0; i < 43; i++) { fake.advance(1000); await busy.sessionGet() }
  fake.advance(200)
  await refused(busy.sessionGet(), 'signedOut')
  assert.deepEqual(await sessions(fake.port), [])
})

test('a fifth session that forgets ends the one that was used longest ago', async () => {
  const fake = await ready()
  const pages = []
  for (let i = 0; i < 4; i++) { pages.push(await signIn(fake, undefined, { remember: false })); fake.advance(1) }
  await pages[0].sessionGet()
  await signIn(fake)
  assert.ok(await pages[0].sessionGet(), 'a remembered browser does not count')
  await signIn(fake, undefined, { remember: false })
  await refused(pages[1].sessionGet(), 'signedOut')
  for (const i of [0, 2, 3]) assert.ok(await pages[i].sessionGet())
})

test('webEnd ends both forms from the app and from another page, and passes over ids it does not know', async () => {
  const fake = await ready()
  const kept = await signIn(fake), once = await signIn(fake, undefined, { remember: false })
  const codes = []
  await kept.newsOpen({ dataTypes: null, onChange() {}, onClose: e => codes.push(e.code) })
  const id = async page => (await sessions(page)).find(s => s.current).id
  assert.deepEqual(await fake.port.webEnd({ ids: ['f'.repeat(32), SECOND, await id(once)] }), DONE)
  await refused(once.sessionGet(), 'signedOut')
  assert.ok(await fake.device(SECOND).sessionGet())
  await signIn(fake, once, { remember: false })
  assert.deepEqual(await once.webEnd({ ids: [await id(kept)] }), DONE)
  await refused(kept.sessionGet(), 'signedOut')
  await news()
  assert.deepEqual(codes, [1008])
})

test('a new password and a suspension end both forms, and the browsers rest', async () => {
  for (const end of [fake => fake.port.passwordSet({ newPassword: 'another long one' }), fake => fake.suspend(true)]) {
    const fake = await ready()
    const kept = await signIn(fake), once = await signIn(fake, undefined, { remember: false })
    await end(fake)
    fake.suspend(false)
    for (const page of [kept, once]) await refused(page.sessionGet(), 'signedOut')
    assert.deepEqual((await sessions(fake.port)).map(s => s.resting), [true])
  }
})

test('revoking an app revokes every browser, ends the sessions and the open request, and voids the words; web access stays on', async () => {
  const fake = await ready()
  const kept = await signIn(fake), once = await signIn(fake, undefined, { remember: false })
  const { words } = await withWords(fake)
  const open = fake.browser()
  await start(fake, open)
  const browsers = (await entries(fake.port, 3)).map(d => d.id)
  assert.equal(browsers.length, 2)
  const [{ id: web }] = await entries(fake.port, 2)
  const { revoked, notRecorded } = await fake.port.deviceRevoke({ ids: [SECOND] })
  assert.deepEqual([revoked[0], revoked.slice(1).sort(), notRecorded], [SECOND, [...browsers, web].sort(), []])
  // The lost app knew the key of the web device: the old one is revoked and there is a new one (SCR-071, 8)
  const devices = await entries(fake.port, 2)
  assert.deepEqual(devices.map(d => [d.id === web, d.revoked]).sort(), [[false, false], [true, true]])
  for (const page of [kept, once]) await refused(page.sessionGet(), 'signedOut')
  await refused(open.webCollect(), 'keyNotAccepted')
  assert.deepEqual(await sessions(fake.port), [])
  assert.deepEqual(await fake.port.webAccess(), { on: true })
  await refused(withWords(fake, undefined, words), 'loginFailed')
  // The same id once more reaches no browser that was confirmed later
  const later = await signIn(fake)
  assert.deepEqual((await fake.port.deviceRevoke({ ids: [SECOND] })).revoked, [SECOND])
  assert.ok(await later.sessionGet())
})

test('revoking a browser ends that one only, and it comes back with another id', async () => {
  const fake = await ready()
  const page = await signIn(fake), other = await signIn(fake)
  const { id } = (await sessions(page)).find(s => s.current)
  assert.deepEqual(await fake.port.deviceRevoke({ ids: [id] }), { revoked: [id], notRecorded: [], notRevoked: {} })
  await refused(page.sessionGet(), 'signedOut')
  assert.ok(await other.sessionGet())
  assert.ok(await fake.device(SECOND).sessionGet())
  await signIn(fake, page)
  assert.notEqual((await sessions(page)).find(s => s.current).id, id)
})

test('the last app cannot be revoked, whatever browsers there are', async () => {
  const fake = await ready()
  const page = await signIn(fake)
  await fake.port.deviceRevoke({ ids: [SECOND, THIRD] })
  assert.deepEqual((await fake.port.deviceRevoke({ ids: [FIRST] })).notRevoked, { [FIRST]: { type: 'forbidden' } })
  await refused(page.sessionGet(), 'signedOut')
})

test('revoking the web device switches web access off', async () => {
  const fake = await ready()
  const page = await signIn(fake)
  const [{ id }] = await entries(fake.port, 2)
  assert.equal((await fake.port.deviceRevoke({ ids: [id] })).revoked.length, 2)
  assert.deepEqual(await fake.port.webAccess(), { on: false })
  await refused(page.sessionGet(), 'signedOut')
})

test('deviceGet says on every device what the signed list could not record', async () => {
  const fake = await ready()
  await signIn(fake)
  const [{ id }] = await entries(fake.port, 3)
  const [{ id: web }] = await entries(fake.port, 2)
  const missing = async port => Object.fromEntries((await port.deviceGet({ ids: null })).list.filter(d => d.notRecorded !== null).map(d => [d.id, d.notRecorded]))
  assert.deepEqual(await missing(fake.port), {})
  fake.fillDeviceList(2)
  const { revoked, notRecorded } = await fake.port.deviceRevoke({ ids: [SECOND] })
  assert.deepEqual([revoked, notRecorded.sort()], [[], [SECOND, id, web].sort()])
  assert.deepEqual(await missing(fake.device(THIRD)), { [SECOND]: 'listFull', [id]: 'listFull', [web]: 'listFull' })
  assert.deepEqual(await fake.port.webAccess(), { on: true })
  const now = (await entries(fake.port, 2)).find(d => !d.revoked).id
  // With room again the same revoke records them, and makes no third web device
  fake.fillDeviceList(3)
  assert.equal((await fake.port.deviceRevoke({ ids: [SECOND] })).revoked.length, 3)
  assert.deepEqual(await missing(fake.port), {})
  assert.deepEqual((await entries(fake.port, 2)).filter(d => !d.revoked).map(d => d.id), [now])
  // The server alone signs no list, and makes no web device. The next revoke by an app does both
  fake.fillDeviceList(9)
  fake.revoke(THIRD)
  assert.deepEqual(await missing(fake.port), { [THIRD]: 'notSigned' })
  const later = await signIn(fake)
  assert.deepEqual((await fake.port.deviceRevoke({ ids: [THIRD] })).revoked, [THIRD, now])
  assert.deepEqual(await missing(fake.port), {})
  assert.deepEqual(await fake.port.webAccess(), { on: true })
  assert.ok(await later.sessionGet())
})

// --- Web words (SCR-082, 2.3)

test('twelve web words take the place of the phone', async () => {
  const fake = await ready()
  const { words } = await fake.port.webWordsMake()
  assert.equal(words.length, 12)
  const [ahead] = await sessions(fake.port)
  assert.deepEqual([ahead.remembered, ahead.resting, ahead.forWords], [true, true, true])
  const page = fake.browser()
  assert.deepEqual(await start(fake, page, { way: 'words' }), { picture: null })
  await refused(fake.port.webRequest({ picture: `inkfoldmail-web:1:${'A'.repeat(22)}:${'A'.repeat(43)}` }), 'notFound')
  await refused(page.webCollect(), 'notRequest')
  await refused(page.webCollect({ words: [...words].reverse() }), 'wrongWords')
  await refused(page.webCollect({ words: fake.words }), 'wrongWords')
  assert.deepEqual(await page.webCollect({ words }), { state: 'signedIn', remembered: true })
  assert.equal((await sessions(page)).find(s => s.current).id, ahead.id)
  // A second one takes the same entry and ends the first; after a logout the words work again
  const { page: second } = await withWords(fake, undefined, words)
  await refused(page.sessionGet(), 'signedOut')
  await second.logout()
  await withWords(fake, page, words)
  const { page: once } = await withWords(fake, undefined, words, false)
  assert.equal((await sessions(once)).find(s => s.current).remembered, false)
  assert.ok(await page.sessionGet())
})

test('new web words make the old ones useless and revoke their browser', async () => {
  const fake = await ready()
  const { page, words } = await withWords(fake)
  const waiting = fake.browser()
  await start(fake, waiting, { way: 'words' })
  const made = await fake.port.webWordsMake()
  assert.notDeepEqual(made.words, words)
  assert.deepEqual(made.notRecorded, [])
  await refused(page.sessionGet(), 'signedOut')
  await refused(waiting.webCollect({ words }), 'keyNotAccepted')
  await start(fake, page, { way: 'words' })
  await refused(page.webCollect({ words }), 'wrongWords')
  await page.webCollect({ words: made.words })
  assert.equal((await entries(fake.port, 3)).filter(d => !d.revoked).length, 1)
  // Revoking the browser of the words voids them
  await fake.port.deviceRevoke({ ids: [(await sessions(page)).find(s => s.current).id] })
  await refused(start(fake, page, { way: 'words' }), 'loginFailed')
})

// --- What belongs to whom (SCR-082, 1.2, item 5)

test('a page has mail and sending, and nothing that belongs to an app', async () => {
  const fake = await ready()
  const page = await signIn(fake)
  assert.ok((await page.mailboxGet({ ids: null })).list.length)
  assert.equal((await page.deviceGet({ ids: null })).list.find(d => d.current).kind, 3)
  // By shape: a screen on a page cannot even ask for the 24 words
  const absent = Object.keys(fake.port).filter(name => !(name in page))
  assert.deepEqual(absent.sort(), ['deviceSet', 'deviceRevoke', 'login', 'passwordSet', 'enrolInvite', 'enrolWords', 'enrolAccount',
    'enrolActivate', 'linkCreate', 'linkDevice', 'linkPending', 'linkReveal', 'linkCollect', 'linkApprove', 'recoveryWrap', 'recoveryDevice',
    'webAccess', 'webAccessSet', 'webWordsMake', 'webRequest', 'webApprove', 'webRefuse'].sort())
  // The second wall: the server refuses them too
  const server = fake.behind(page)
  await refused(server.deviceSet({ update: {} }), 'forbidden')
  await refused(server.deviceRevoke({ ids: [SECOND] }), 'forbidden')
  const calls = {
    login: { password: fake.password }, passwordSet: { newPassword: 'x' }, enrolInvite: { invite: fake.invite }, enrolWords: {}, enrolAccount: {},
    enrolActivate: {}, linkCreate: {}, linkDevice: {}, linkPending: {}, linkReveal: {}, linkCollect: {}, linkApprove: {}, recoveryWrap: {},
    recoveryDevice: {}, webAccess: {}, webAccessSet: { on: false }, webWordsMake: {}, webRequest: {}, webApprove: {}, webRefuse: {},
  }
  for (const [name, args] of Object.entries(calls)) await refused(server[name](args), 'notFound')
  for (const name of ['webBrowser', 'webLogin', 'webCollect']) await refused(fake.port[name]({}), 'notFound')
  for (const name of ['webAccess', 'webSessions', 'webRequest', 'webWordsMake']) await refused(fake.device()[name](), 'signedOut')
  assert.throws(() => fake.browser(FIRST), /no such browser/)
})

// --- Recovery (SCR-071, 6)

test('a recovery revokes the web device and every browser by itself, and web access is off', async () => {
  const fake = await ready()
  const page = await signIn(fake)
  await withWords(fake)
  const next = fake.device()
  const { devices } = await next.recoveryWrap({ sheet: fake.sheet, words: fake.words })
  assert.deepEqual(devices.map(d => d.kind).sort(), [1, 1, 1, 2, 3, 3])
  assert.deepEqual(await next.recoveryDevice({ password: 'chosen by the member', revoke: [THIRD] }), GONE)
  await refused(page.sessionGet(), 'signedOut')
  await next.login({ password: 'chosen by the member' })
  const list = (await next.deviceGet({ ids: null })).list
  assert.deepEqual(list.filter(d => !d.revoked).map(d => d.kind), [1, 1, 1])
  assert.deepEqual(await next.webAccess(), { on: false })
  assert.deepEqual(await sessions(next), [])
})

test('a recovery with a full list names the browsers that it could not record', async () => {
  const fake = await ready()
  await signIn(fake)
  fake.fillDeviceList(1)
  const next = fake.device()
  await next.recoveryWrap({ sheet: fake.sheet, words: fake.words })
  assert.equal((await next.recoveryDevice({ password: 'chosen by the member', revoke: [] })).notRecorded.length, 2)
  await next.login({ password: 'chosen by the member' })
  assert.deepEqual(await next.webAccess(), { on: false })
})

test('a remembered browser takes no place of a session that forgets', async () => {
  const fake = await ready()
  const pages = [await signIn(fake)]
  for (let i = 0; i < 4; i++) { fake.advance(1); pages.push(await signIn(fake, undefined, { remember: false })) }
  for (const page of pages) assert.ok(await page.sessionGet())
})

test('recording a blocked app later does not reach a browser that was confirmed in between', async () => {
  const fake = await ready()
  fake.fillDeviceList(0)
  await fake.port.deviceRevoke({ ids: [SECOND] })
  const later = await signIn(fake)
  fake.fillDeviceList(2)
  assert.equal((await fake.port.deviceRevoke({ ids: [SECOND] })).revoked.length, 2)
  assert.ok(await later.sessionGet())
})

test('web words need a fresh login of the app, and switching off needs none', async () => {
  const fake = await ready()
  fake.advance(900)
  await refused(fake.port.webWordsMake(), 'forbidden')
  assert.deepEqual(await fake.port.webAccessSet({ on: true }), GONE, 'nothing is added')
  assert.deepEqual(await fake.port.webAccessSet({ on: false }), GONE)
  await refused(fake.port.webWordsMake(), 'notFound')
})

test('no place for a new web device after an app was revoked: web access is off', async () => {
  const data = exampleData()
  data.devices.push(...Array.from({ length: 14 }, (_, i) => ({ id: String(i).padStart(32, '0'), name: 'x', created: 1, kind: 1 })))
  const fake = createFake({ data })
  await fake.port.login({ password: fake.password })
  await fake.port.webAccessSet({ on: true })
  fake.fillDeviceList(0)
  assert.equal((await fake.port.deviceRevoke({ ids: ['0'.repeat(32)] })).notRecorded.length, 2)
  assert.deepEqual(await fake.port.webAccess(), { on: false })
})

test('a server without a web name says so, serves no page and switches nothing on', async () => {
  const fake = await ready()
  const page = await signIn(fake)
  assert.equal((await page.sessionGet()).capabilities.web, true)
  fake.capability('web', false)
  assert.equal((await fake.port.sessionGet()).capabilities.web, false)
  await refused(page.sessionGet(), 'notKnown')
  await refused(start(fake, fake.browser()), 'notKnown')
  await refused(fake.port.webWordsMake(), 'notFound')
  await refused(fake.port.webRequest({ picture: 'x' }), 'notFound')
  assert.deepEqual(await fake.port.webAccessSet({ on: false }), GONE)
  await refused(fake.port.webAccessSet({ on: true }), 'notFound')
  assert.deepEqual(await fake.port.webAccess(), { on: false })
})

test('new reading keys: every call of a page says so until it logs in again', async () => {
  const fake = await ready()
  const page = await signIn(fake), once = await signIn(fake, undefined, { remember: false })
  const { id } = (await sessions(page)).find(s => s.current)
  fake.changeKeys()
  const calls = { sessionGet: {}, mailboxGet: { ids: null }, letterOpen: { id: 'eE' }, quotaGet: { ids: null }, webSessions: {}, logout: {},
    newsOpen: { dataTypes: null, onChange() {} } }
  for (const at of [page, once, fake.browser(id)]) {
    for (const [name, args] of Object.entries(calls)) await refused(at[name](args), 'keysChanged')
  }
  assert.deepEqual(await page.webBrowser(), { canRemember: true, known: true }, 'it sends nothing')
  assert.ok(await fake.port.sessionGet(), 'an app is not asked')
  await refused(start(fake, page, { password: 'not it' }), 'loginFailed')
  await refused(page.sessionGet(), 'keysChanged')
  await signIn(fake, page)
  assert.ok(await page.sessionGet())
  assert.equal((await entries(fake.port, 3)).length, 1)
  await refused(once.sessionGet(), 'keysChanged')
})

test('with web access a password has at least 12 characters', async () => {
  const fake = await ready()
  await refused(fake.port.passwordSet({ newPassword: 'eleven char' }), 'weakPassword')
  await refused(fake.port.passwordSet({ newPassword: '\u{1F600}'.repeat(11) }), 'weakPassword')
  assert.deepEqual(await fake.port.webAccessSet({ on: false }), GONE)
  assert.deepEqual(await fake.port.passwordSet({ newPassword: 'eleven char' }), DONE)
  await fake.port.login({ password: 'eleven char' })
  await refused(fake.port.webAccessSet({ on: true }), 'weakPassword')
  await fake.port.passwordSet({ newPassword: 'twelve chars' })
  await fake.port.login({ password: 'twelve chars' })
  assert.deepEqual(await fake.port.webAccessSet({ on: true }), GONE)
  assert.deepEqual(await fake.port.passwordSet({ newPassword: 'twelve again' }), DONE)
})
