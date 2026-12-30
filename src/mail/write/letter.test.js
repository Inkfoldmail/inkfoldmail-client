import test from 'node:test'
import assert from 'node:assert/strict'
import { forwardOf, letterOf, people, refusal, replyTo, rich, words } from './letter.js'
import { html } from '../../ui/html.js'

test('a field with addresses: names that are known, no address twice', () => {
  const names = new Map([['hana@example.com', 'Hana Mori']])
  assert.deepEqual(people(' Hana@example.com, leo@example.com,,hana@example.com', names),
    [{ name: 'Hana Mori', address: 'hana@example.com' }, { name: '', address: 'leo@example.com' }])
  assert.deepEqual(people(''), [])
})

test('formatting is escaped, and the text stays as it was typed', () => {
  assert.equal(String(html`${rich('**__a__** *<i>* ~~c~~ 2*3')}`), '<strong><u>a</u></strong> <em>&lt;i&gt;</em> <s>c</s> 2*3')
  const draft = { to: 'a@example.com', subject: '', body: 'One <b>\n**two**' }
  assert.equal(letterOf(draft).html, 'One &lt;b&gt;<br><strong>two</strong><br>')
  assert.equal(letterOf(draft).text, draft.body)
  assert.equal(letterOf({ ...draft, body: 'plain <b>' }).html, null)
})

test('reply and forward', () => {
  const letter = { from: { name: 'Hana Mori', address: 'hana@example.com' }, subject: 'Tea', text: 'At four?' }
  assert.deepEqual(replyTo(letter), { heading: 'Reply', to: 'hana@example.com', subject: 'Re: Tea' })
  assert.equal(replyTo({ ...letter, subject: 'Re: Tea' }).subject, 'Re: Tea')
  assert.deepEqual(forwardOf(letter, []), { subject: 'Fwd: Tea', body: '\n\nForwarded message from Hana Mori\nAt four?', files: [] })
})

test('what comes from outside has no hidden characters when it enters the editor', () => {
  const letter = { from: { name: 'Ha\u202ena', address: 'hana@example.com' }, subject: 'Te\u202ea', text: 'At\u0007 four?\nYes' }
  assert.equal(replyTo(letter).subject, 'Re: Te\ufffda')
  assert.equal(replyTo({ ...letter, subject: 'Re: Te\u202ea' }).subject, 'Re: Te\ufffda')
  assert.deepEqual(forwardOf(letter, [{ name: 'x\u202efdp.exe' }]),
    { subject: 'Fwd: Te\ufffda', body: '\n\nForwarded message from Ha\ufffdna\nAt\ufffd four?\nYes', files: [{ name: 'x\ufffdfdp.exe' }] })
})

test('the words of a state promise no more than is known', () => {
  assert.equal(words({ state: 'sending' }).short, 'Being sent')
  assert.doesNotMatch(words({ state: 'sending' }).long, /not sent/i)
  for (const state of ['unknown', 'a state of a later server']) assert.equal(words({ state }).short, 'Unknown')
  assert.equal(words({ state: 'delivered' }).short, 'Sent')
  assert.match(words({ state: 'failed', failure: 'keyExpired' }).long, /^Not sent/)
  assert.doesNotMatch(words({ state: 'failed', failure: 'undelivered' }).long, /not sent/i)
  assert.match(refusal('a refusal of a later server'), /Nothing was sent/)
})
