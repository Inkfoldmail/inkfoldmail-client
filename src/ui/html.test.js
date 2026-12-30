import test from 'node:test'
import assert from 'node:assert/strict'
import { html, trusted } from './html.js'

const HOSTILE = `"><img src=x onerror='alert(1)'>&amp;`
const SAFE = '&quot;&gt;&lt;img src=x onerror=&#39;alert(1)&#39;&gt;&amp;amp;'

test('hostile text comes out as text, between tags and in an attribute', () => {
  assert.equal(String(html`<b title="${HOSTILE}">${HOSTILE}</b>`), `<b title="${SAFE}">${SAFE}</b>`)
})

test('hostile text in a list is escaped entry by entry', () => {
  assert.equal(String(html`<p>${['<i>', html`<b>${'<u>'}</b>`]}</p>`), '<p>&lt;i&gt;<b>&lt;u&gt;</b></p>')
})

test('built markup goes in as it is, once', () => {
  assert.equal(String(html`<p>${html`<b>${'a&b'}</b>`}</p>`), '<p><b>a&amp;b</b></p>')
})

test('nothing that data can look like passes as built markup', () => {
  const real = html`<b></b>`
  for (const fake of [{ text: '<script>' }, { toString: () => '<script>' }, String(html`<script>`), JSON.parse('{"__proto__":{"text":"<script>"}}'),
    Object.assign(Object.create(Object.getPrototypeOf(real)), { text: '<script>' })]) {
    let out = ''
    try { out = String(html`${fake}`) } catch { /* refused is fine too */ }
    assert.ok(!out.includes('<script'), out)
  }
})

test('nothing, no and yes draw nothing; zero is a number', () => {
  assert.equal(String(html`${null}${undefined}${false}${true}${0}`), '0')
})

test('a value outside quotes is refused, because escaping cannot protect it there', () => {
  assert.throws(() => html`<a class=${'x onclick=alert(1)'}>`, /quotes/)
})

test('trusted takes a text of our own as markup', () => {
  assert.equal(String(html`<svg>${trusted('<path/>')}</svg>`), '<svg><path/></svg>')
})
