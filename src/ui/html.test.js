import test from 'node:test'
import assert from 'node:assert/strict'
import { address, color, html, link, put, swap, trusted } from './html.js'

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

test('a plain value inside a tag and outside quotes is refused: it could bring attributes or a tag of its own', () => {
  assert.throws(() => html`<button ${'data-do=os:ios autofocus'}>`, /quotes/)
  assert.throws(() => html`<input name="a" ${'formaction=x disabled'}>`, /quotes/)
  assert.throws(() => html`<${'script src=x'}>`, /quotes/)
  assert.throws(() => html`<b ${['x']}></b>`, /quotes/)
  assert.throws(() => html`<b title="a>b" ${'x'}></b>`, /quotes/, 'a > inside quotes does not end the tag')
})

test('attributes built with html go into a tag, and nothing goes there', () => {
  assert.equal(String(html`<input ${html`maxlength="${25}" required`} ${null}${false}${undefined}${''}>`), '<input maxlength="25" required >')
})

test('a plain value does not get into a tag inside other markup', () => {
  assert.throws(() => html`<b ${html`${'onclick=x'}`}></b>`, /quotes/)
  assert.throws(() => html`<b ${html`title=${'x'}`}></b>`, /quotes/)
  assert.throws(() => html`<b ${html`${html`${'x'}`}`}></b>`, /quotes/)
  assert.throws(() => html`<a ${html`href="${'javascript:x'}"`}></a>`, /href/)
  assert.throws(() => html`<b ${html`><i`}></b>`, /tag/, 'attributes that end the tag')
})

test('markup does not go into quotes, and a piece ends outside every tag', () => {
  assert.throws(() => html`<b title="${html`<i title="x"></i>`}"></b>`, /title/)
  assert.throws(() => html`<b title="x`, /not closed/)
  assert.throws(() => html`<b`, /not closed/)
})

test('an address, and a style, that is a plain text is refused', () => {
  for (const make of [x => html`<a href="${x}"></a>`, x => html`<img src='${x}'>`, x => html`<video poster="${x}">`, x => html`<form action="${x}">`,
    x => html`<button FormAction = "${x}">`, x => html`<svg><a xlink:href="${x}"></a></svg>`, x => html`<i data-style="${x}"></i>`]) {
    for (const plain of ['https://example.com/', 'javascript:alert(1)', 'color:red', null, html`x`]) assert.throws(() => make(plain), TypeError)
  }
  assert.throws(() => html`<a href="java${address('https://example.com/')}"></a>`, /href/, 'only a whole address')
})

test('a checked address is one of the web, of mail, of this window or of our own files', () => {
  assert.equal(String(html`<a href="${address('https://example.com/a?b=1&c="')}"></a>`), '<a href="https://example.com/a?b=1&amp;c=%22"></a>')
  assert.equal(String(html`<img src="${address('style/assets/p1.webp')}">`), '<img src="style/assets/p1.webp">')
  for (const good of ['http://example.org/', 'mailto:hana@example.com', 'blob:https://example.com/1']) assert.equal(String(address(good)), good)
  for (const bad of ['javascript:alert(1)', ' java\nscript:alert(1)', 'JAVASCRIPT:x', 'data:text/html,x', 'vbscript:x', 'file:///x', '//example.com/x', '/x', '?view=mail',
    'style/assets/../../x', 'style/assets/x?y', '', null, { toString: () => 'javascript:x' }]) assert.equal(address(bad), null, String(bad))
})

test('a style takes numbers and checked colours only', () => {
  assert.equal(String(html`<i data-style="width:${34}px;--color:${color('#9278df')}"></i>`), '<i data-style="width:34px;--color:#9278df"></i>')
  for (const bad of ['34', 'red', NaN, Infinity, address('https://example.com/')]) assert.throws(() => html`<i data-style="width:${bad}"></i>`, /data-style/)
  assert.throws(() => color('red;position:fixed'), TypeError)
  assert.throws(() => color('#fff;position:fixed'), TypeError)
  assert.throws(() => html`<a href="${color('#fff')}"></a>`, /href/)
})

test('the name of an attribute cannot be hidden from the check', () => {
  const x = 'javascript:alert(1)', far = [`<a href${' '.repeat(100)}="`, '"></a>']
  for (const make of [
    () => html`<a href=${html`"${x}"`}></a>`, () => html`<a href${html`="${x}"`}></a>`, () => html`<a href ${html`="${x}"`}></a>`, () => html`<a hr${html`ef="${x}"`}></a>`,
    () => html`<a ${html`hr`}${html`ef="${x}"`}></a>`, () => html`<a ${html`${html`hr`}${html`ef="${x}"`}`}></a>`, () => html(far, x),
    () => html`<a ${html`href`}="${x}"></a>`, () => html`<a hr${null}ef="${x}"></a>`, () => html`<a title="t"href="${x}"></a>`,
    () => html`<a ${html`title="t"`}href="${x}"></a>`,
  ]) assert.throws(make, TypeError, String(make))
})

test('a quote that does not begin the value of an attribute is refused: a space in the value would begin another attribute', () => {
  const x = 'a onclick=alert(1)'
  for (const make of [() => html`<a title= ${html`lang="${x}"`}></a>`, () => html`<a title=lang="${x}"></a>`, () => html`<a title= lang="${x}"></a>`,
    () => html`<b="${x}"></b>`, () => html`<b "${x}"></b>`]) assert.throws(make, TypeError, String(make))
})

test('attributes from html stand after a space, one after the other', () => {
  assert.equal(String(html`<b ${html`lang="${'en'}"`} ${html`hidden`} ${html`title = "${'t'}"`}></b>`), '<b lang="en" hidden title = "t"></b>')
  assert.equal(String(html`<b class="x" ${html`${html`lang="${'en'}"`}`}></b>`), '<b class="x" lang="en"></b>')
  assert.throws(() => html`<b ${[html`lang="en"`, html`hidden`]}></b>`, /space/)
  assert.throws(() => html`<b title ${html`=x`}></b>`, /name/)
})

test('every attribute that loads something takes a checked address, and one that styles or runs something takes no value', () => {
  const good = address('https://example.com/')
  for (const make of [x => html`<img srcset="${x}">`, x => html`<object data="${x}"></object>`, x => html`<a ping="${x}"></a>`, x => html`<body background="${x}">`]) {
    assert.throws(() => make('https://example.com/'), /address/)
    assert.match(String(make(good)), /="https:\/\/example\.com\/"/)
  }
  for (const make of [x => html`<i style="${x}"></i>`, x => html`<i style="width:${x}px"></i>`, x => html`<i onclick="${x}"></i>`, x => html`<i OnFocus='${x}'></i>`,
    x => html`<iframe srcdoc="${x}"></iframe>`, x => html`<iframe SrcDoc='a${x}'></iframe>`]) {
    for (const value of ['x', '', 3, null, good, color('#fff')]) assert.throws(() => make(value), /takes no value/)
  }
  assert.equal(String(html`<i data-on="${'x'}" data-data="${'y'}"></i>`), '<i data-on="x" data-data="y"></i>')
})

test('put and swap show only what html built', () => {
  const el = { innerHTML: 'before', replaceWith() { assert.fail('replaced') } }
  globalThis.document = { createElement: () => ({}) }
  try {
    for (const plain of ['<b>x</b>', { toString: () => '<b>' }, null, address('https://example.com/')]) {
      assert.throws(() => put(el, plain), TypeError)
      assert.throws(() => swap(el, plain), TypeError)
    }
  } finally { delete globalThis.document }
  assert.equal(el.innerHTML, 'before')
})

test('a link of a letter goes to the web or to mail, never into this window or to our own files', () => {
  assert.equal(String(link('HTTPS://example.com/a')), 'https://example.com/a')
  assert.equal(String(link('mailto:hana@example.com')), 'mailto:hana@example.com')
  for (const bad of [' https://example.com/', '\u00a0https://example.com/', '\u0001https://example.com/', 'ht\ttps://example.com/', 'https:example.com', 'blob:https://example.com/1', 'style/assets/p1.webp', 'javascript:alert(1)', 'java\nscript:x', 'data:text/html,x', '//example.com/x', '#top', '', 'intent://x', 'file:///x']) assert.equal(link(bad), null, bad)
})

test('only letterFrame makes the document of a frame', () => {
  for (const plain of ['<b>x</b>', address('https://example.com/'), null]) assert.throws(() => html`<iframe srcdoc="${plain}"></iframe>`, /srcdoc/)
})
