import test from 'node:test'
import assert from 'node:assert/strict'
import { html } from './html.js'
import { avatar, btn, field, portraits, scene, select } from './parts.js'

globalThis.matchMedia = () => ({ matches: false })

test('a button without a tip has no label of its own; a hostile tip stays a text', () => {
  assert.doesNotMatch(String(btn('close', 'Close')), /aria-label/)
  assert.match(String(btn('close', 'x', '', '" autofocus x="')), /title="&quot; autofocus x=&quot;"/)
})

test('fields take attributes from html and refuse them as a text', () => {
  assert.match(String(field('To', 'to', '<b>', 'email', html`required`)), /value="&lt;b&gt;" required>/)
  assert.match(String(select('Show', 'show', [['a', 'All']], 'a')), /<option value="a" selected>All/)
  assert.throws(() => field('To', 'to', '', 'email', 'required'), /quotes/)
})

test('pictures are our own files; a person without one gets the initials', () => {
  portraits.set('hana@example.com', 'p0.webp')
  assert.match(String(avatar({ name: 'Hana Mori', address: 'hana@example.com' })), /src="style\/assets\/p0\.webp"/)
  assert.match(String(avatar({ name: '<Leo Bennett', address: 'leo@example.com' })), /width:40px;height:40px">&lt;B</)
  assert.match(String(scene('spring')), /poster="style\/assets\/spring\.webp" src="style\/assets\/spring\.mp4"/)
})
