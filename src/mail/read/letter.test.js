import test from 'node:test'
import assert from 'node:assert/strict'
import { createFake } from '../../fake/fake.js'
import { drawLetter, drawSecurity, fileName, picturesOf, shortName, toSave, trust } from './letter.js'

const HANA = { name: 'Hana Mori', address: 'hana.mori@example.com' }
const auth = { spf: 'pass', dkim: 'pass', dmarc: 'fail', tls: 'TLS 1.3' }
const files = [{ name: 'notes.txt', type: 'text/plain', bytes: new Uint8Array(3) }, { name: 'river.webp', type: 'image/webp', bytes: new Uint8Array(3) }]

/** A letter as the port gives it out, before and after it was opened, and the port. */
async function arrived(letter = {}) {
  const fake = createFake(), { port } = fake
  const id = fake.deliver({ from: HANA, subject: 'Tea', text: 'Hi Jamie,\n\nSee https://shop.example/a.\n\nHana', attachments: files, auth, ...letter })
  const row = (await port.encryptedEmailGet({ ids: [id] })).list[0]
  return { id, port, row, letter: await port.letterOpen({ id }), me: await port.sessionGet(), mailboxes: (await port.mailboxGet({ ids: null })).list }
}
const drawn = ({ me, mailboxes }, letter, more) => String(drawLetter({ letter, opened: true, trouble: '', pictures: [], related: [], list: [], mailboxes, me, narrow: false, mobile: false, ...more }))
const security = letter => drawSecurity(letter).flat(9).join('')

/** What acts on a claim of the letter: an answer, a contact, a link, a file, Ori. */
const ACTS = /data-do="(reply|forward|draft|ai|contact:|download:|photo:)|<a /

test('stage 1: the row is shown as claims with a sign, and nothing acts on it', async () => {
  const it = await arrived(), page = drawn(it, it.row, { opened: false })
  assert.match(page, /Not checked yet/)
  assert.match(page, /Checking this letter/)
  assert.match(page, /Hana Mori/)
  assert.doesNotMatch(page, ACTS)
  assert.doesNotMatch(page, /TLS 1\.3/)
})

test('stage 2: a letter that cannot be checked shows no text, no result and no way to answer', async () => {
  const it = await arrived({ outcome: 'cannotCheck' }), page = drawn(it, it.letter)
  assert.match(page, /This device cannot check the letter now/)
  assert.doesNotMatch(page, ACTS)
  assert.doesNotMatch(page, /TLS 1\.3|shop\.example/)
  assert.doesNotMatch(security(it.letter), /SPF|TLS/)
})

test('stage 3: a checked letter shows its text, its links, its files and the statement of the edge', async () => {
  const it = await arrived(), page = drawn(it, it.letter)
  assert.match(page, /<a href="https:\/\/shop\.example\/a" target="_blank" rel="noopener noreferrer">https:\/\/shop\.example\/a<\/a>\./)
  assert.match(page, /<p class="sign">Hana<\/p>/)
  for (const act of ['reply', 'forward', 'contact:hana.mori@example.com', 'download:1']) assert.ok(page.includes(`data-do="${act}"`), act)
  assert.match(page, />TLS 1\.3</)
  assert.match(security(it.letter), /SPF.*protocol good">Pass/s)
  assert.match(security(it.letter), /DMARC.*protocol caution">Fail/s)
})

test('a letter that fails its check stays, says so, and shows nothing of itself', async () => {
  for (const outcome of ['bodyFails', 'listFails']) {
    const it = await arrived({ outcome }), page = drawn(it, it.letter)
    assert.match(page, /This letter failed its check/)
    assert.doesNotMatch(page, ACTS)
    assert.doesNotMatch(page, /Hana|Tea|shop\.example|notes\.txt|TLS/)
    const after = (await it.port.encryptedEmailGet({ ids: [it.id] })).list[0]
    assert.deepEqual(after.mailboxIds, it.row.mailboxIds, 'it is where it was')
  }
})

test('a letter that is not verified shows its text without links, results, pictures or files to save', async () => {
  const it = await arrived({ outcome: 'notVerified' }), page = drawn(it, it.letter)
  assert.match(page, /Not verified/)
  assert.match(page, /See https:\/\/shop\.example\/a/)
  assert.match(page, /notes\.txt/)
  assert.doesNotMatch(page, ACTS)
  assert.doesNotMatch(page, /TLS 1\.3/)
  assert.deepEqual(picturesOf(it.letter), [])
})

test('a lost connection is not a failed check', async () => {
  const it = await arrived(), page = drawn(it, it.row, { opened: false, trouble: 'Check your connection' })
  assert.match(page, /could not be opened/)
  assert.match(page, new RegExp(`data-do="read:${it.id}"`))
  assert.doesNotMatch(page, /failed its check|Checking/)
})

test('spam adds a warning at every stage and takes no other away', () => {
  assert.deepEqual(trust({ check: 'notChecked', auth: null, spam: true }), ['Not checked yet · Review sender', 'caution'])
  assert.deepEqual(trust({ check: 'checked', auth, spam: true }), ['Review sender', 'caution'])
  assert.deepEqual(trust({ check: 'notVerified', auth: null, spam: true }), ['Not verified', 'caution'])
  assert.deepEqual(trust({ check: 'failed', auth: null, spam: null }), ['Failed its check', 'caution'])
  assert.deepEqual(trust({ check: 'checked', auth: null, spam: false }), ['Checked', ''])
  assert.deepEqual(trust({ check: 'checked', spam: false }), ['Checked', ''], 'the row of a letter that was checked before')
})

test('hostile plain text and names come out as text, and only a web address becomes a link', async () => {
  const evil = '"><img src=x onerror=alert(1)>'
  const it = await arrived({ from: { name: evil, address: evil }, subject: evil, text: `${evil} **${evil}** javascript:alert(1) https://a.example/"onclick=x`, cc: [{ name: '', address: evil }],
    attachments: [{ name: evil, type: evil, bytes: new Uint8Array(1) }], auth: { spf: evil, dkim: evil, dmarc: evil, tls: evil } })
  for (const page of [drawn(it, it.letter), drawn(it, it.row, { opened: false }), security(it.letter)]) assert.doesNotMatch(page, /<img src=x|"onclick=/)
  assert.deepEqual([...drawn(it, it.letter).matchAll(/<a href="([^"]*)"/g)].map(m => m[1]), ['https://a.example/'])
})

test('the name of a file cannot turn around unseen, and an SVG is no picture', () => {
  assert.equal(fileName('invoice\u202egpj.exe'), 'invoice\ufffdgpj.exe')
  assert.equal(fileName('\u202e'), '\ufffd')
  assert.equal(fileName(' \n'), 'attachment')
  assert.equal(fileName('plan.pdf\u00a0\u00a0\u00a0\n  .exe'), 'plan.pdf .exe')
  assert.equal(shortName('a very long name of a harmless picture.jpg      .exe'), 'a very long name of …re.jpg .exe')
  assert.equal(shortName('Review notes.txt'), 'Review notes.txt')
  assert.deepEqual(picturesOf({ check: 'checked', attachments: [{ type: 'image/svg+xml' }, { type: 'text/html' }] }), [])
})

test('the pager counts in the list beside it and goes round', async () => {
  const it = await arrived(), page = drawn(it, it.letter, { list: ['e1', 'e2', it.id] })
  assert.match(page, /3 of 3/)
  assert.match(page, /data-do="read:e2"[^>]*Previous/)
  assert.match(page, /data-do="read:e1"[^>]*Next/)
  assert.doesNotMatch(drawn(it, it.letter), /pager/)
})

test('a file is saved under its readable name and never with the type of the sender', () => {
  const { name, file } = toSave('page\u202elmth.exe', new Uint8Array(3))
  assert.deepEqual([name, file.type, file.size], ['page\ufffdlmth.exe', 'application/octet-stream', 3])
})

test('the links and pictures of an HTML letter are there only when it is checked', async () => {
  const node = (localName, attributes, ...childNodes) => ({ nodeType: 1, localName, childNodes,
    textContent: 'our tea', getAttribute: key => attributes[key] ?? null, hasAttribute: key => key in attributes, querySelector: () => null })
  const picture = 'data:image/gif;base64,AAAA', body = node('body', {}, node('a', { href: 'https://shop.example/tea' }, { nodeType: 3, data: 'our tea' }), node('img', { src: picture }))
  globalThis.DOMParser = class { parseFromString() { return { body } } }
  try {
    for (const [outcome, there] of [['good', true], ['notVerified', false]]) {
      const it = await arrived({ outcome, html: 'x', text: '' }), page = drawn(it, it.letter)
      assert.match(page, /<iframe[^>]* sandbox="" [^>]*srcdoc="[^"]*our tea/, outcome)
      assert.equal(page.includes('Links in this letter'), there, outcome)
      assert.equal(page.includes('href="https://shop.example/tea"'), there, outcome)
      assert.equal(page.includes(picture), there, outcome)
    }
  } finally { delete globalThis.DOMParser }
})

test('the address of the sender always stands beside the name', async () => {
  for (const outcome of ['good', 'cannotCheck', 'notVerified']) {
    const it = await arrived({ outcome, from: { name: 'security@bank.example', address: 'eve@evil\u202e.example' } })
    for (const [letter, opened] of [[it.row, false], [it.letter, true]]) assert.match(drawn(it, letter, { opened }), /<strong>security@bank\.example<\/strong><small[^>]*>eve@evil\ufffd\.example<\/small>/)
  }
})

test('a checked letter whose sender passed no check says so and can still be answered', async () => {
  for (const [spf, dkim, dmarc, words] of [['fail', 'fail', 'fail', 'Sender not verified'], ['none', 'none', 'none', 'Sender not verified'], ['fail', 'pass', 'fail', 'TLS 1.3'], ['pass', 'fail', 'fail', 'TLS 1.3']]) {
    const it = await arrived({ auth: { spf, dkim, dmarc, tls: 'TLS 1.3' } }), page = drawn(it, it.letter)
    assert.match(page, new RegExp(`protocol ${words === 'TLS 1.3' ? '' : 'caution'}">${words}<`))
    assert.match(page, /data-do="reply"/)
    if (words !== 'TLS 1.3') assert.match(security(it.letter), /None of the checks of the sender passed/)
  }
})

test('a letter without a sender or a recipient is drawn', async () => {
  const it = await arrived()
  for (const letter of [it.row, it.letter]) {
    const page = drawn(it, { ...letter, from: null, to: null }, { opened: letter === it.letter })
    assert.match(page, /Unknown sender/)
    assert.doesNotMatch(page, /contact:/)
    security({ ...letter, from: null })
  }
  assert.match(drawn(it, it.letter, { related: [{ ...it.row, from: null, to: null }] }), /Unknown sender/)
})

test('a link in plain text shows where it goes, not what looks like it', async () => {
  const it = await arrived({ text: 'https://\u0430pple.example/ and https://shop.example/a\u202eb' }), page = drawn(it, it.letter)
  assert.match(page, />https:\/\/xn--pple-43d\.example\/<\/a>/)
  assert.match(page, />https:\/\/shop\.example\/a%E2%80%AEb<\/a>/)
})

test('a sign that turns the direction is shown wherever the letter gives a name or a subject', async () => {
  const turned = 'a\u202eb', it = await arrived({ from: { name: turned, address: turned }, subject: turned, cc: [{ name: turned, address: 'c@example.org' }] })
  const page = drawn(it, it.letter, { related: [it.letter], mailboxes: [...it.mailboxes, { id: 'mZ', role: null, name: turned }], letter: { ...it.letter, mailboxIds: { mZ: true } } })
  assert.equal(page.replace(/data-do="[^"]*"/g, '').includes('\u202e'), false)
  assert.ok(page.split('a\ufffdb').length > 6)
})
