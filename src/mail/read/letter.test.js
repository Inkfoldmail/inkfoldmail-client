import test from 'node:test'
import assert from 'node:assert/strict'
import { createFake } from '../../fake/fake.js'
import { drawLetter, drawSecurity, fileName, picturesOf, trust } from './letter.js'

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
})

test('hostile plain text and names come out as text, and only a web address becomes a link', async () => {
  const evil = '"><img src=x onerror=alert(1)>'
  const it = await arrived({ from: { name: evil, address: evil }, subject: evil, text: `${evil} **${evil}** javascript:alert(1) https://a.example/"onclick=x`, cc: [{ name: '', address: evil }],
    attachments: [{ name: evil, type: evil, bytes: new Uint8Array(1) }], auth: { spf: evil, dkim: evil, dmarc: evil, tls: evil } })
  for (const page of [drawn(it, it.letter), drawn(it, it.row, { opened: false }), security(it.letter)]) assert.doesNotMatch(page, /<img src=x|"onclick=/)
  assert.deepEqual([...drawn(it, it.letter).matchAll(/<a href="([^"]*)"/g)].map(m => m[1]), ['https://a.example/'])
})

test('the name of a file cannot turn around, and an SVG is no picture', () => {
  assert.equal(fileName('invoice\u202egpj.exe'), 'invoicegpj.exe')
  assert.equal(fileName('\u202e'), 'attachment')
  assert.deepEqual(picturesOf({ check: 'checked', attachments: [{ type: 'image/svg+xml' }, { type: 'text/html' }] }), [])
})

test('the pager counts in the list beside it and goes round', async () => {
  const it = await arrived(), page = drawn(it, it.letter, { list: ['e1', 'e2', it.id] })
  assert.match(page, /3 of 3/)
  assert.match(page, /data-do="read:e2"[^>]*Previous/)
  assert.match(page, /data-do="read:e1"[^>]*Next/)
  assert.doesNotMatch(drawn(it, it.letter), /pager/)
})
