// The cleaning of a letter alone, behind no other wall. Node has no parser for HTML, so a small one stands here. It only has to find
// the elements of the hostile letters: what comes out is written by `cleanLetter`, and the lists below are the test's own.
// `hostile` in tools/ci/frame.py shows the same letters with the browser's parser.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { cleanLetter } from './html.js'

const ELEMENTS = ('a abbr address article aside b bdi bdo big blockquote br caption center cite code col colgroup dd del dfn div dl dt em figcaption figure font footer h1 h2 h3 h4 h5 h6 '
  + 'header hr i img ins kbd li main mark nav ol p pre q s samp section small span strike strong sub sup table tbody td tfoot th thead time tr tt u ul var wbr').split(' ')
const ATTRIBUTES = 'align alt border cellpadding cellspacing colspan dir height lang nowrap rowspan size start title valign width'.split(' ')
const VOID = 'area base bgsound br col embed frame hr image img input keygen link meta param source track wbr'.split(' ')
const RAW = 'script style xmp iframe noembed noframes textarea title plaintext'.split(' ')
const HTML = 'html'

const decode = text => text.replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(n))
  .replace(/&(lt|gt|quot|nbsp|amp);/g, (_, n) => ({ lt: '<', gt: '>', quot: '"', nbsp: '\u00a0', amp: '&' })[n])

const textNode = data => ({ nodeType: 3, data, textContent: data })
function element(localName, attributes, parent) {
  const foreign = ['svg', 'math'].includes(localName) || (parent && parent.namespaceURI !== HTML)
  return {
    nodeType: 1, localName, namespaceURI: foreign ? 'foreign' : HTML, childNodes: [], parent,
    getAttribute: key => attributes.get(key) ?? null, hasAttribute: key => attributes.has(key),
    get textContent() { return this.childNodes.map(n => n.textContent ?? '').join('') },
    querySelector(name) { for (const n of this.childNodes) { const found = n.localName === name ? n : n.querySelector?.(name); if (found) return found } return null },
  }
}

/** Scripts are off, as in the frame: `noscript` has elements inside. */
function parse(source) {
  const root = element('body', new Map(), null)
  let at = root, rest = source
  while (rest) {
    const comment = /^<!--[^]*?(?:--!?>|$)|^<![^>]*>/.exec(rest), close = /^<\/([a-z][^\s/>]*)[^>]*>/i.exec(rest)
    const open = /^<([a-z][^\s/>]*)((?:[\s/]+|[^\s/>=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)>/i.exec(rest)
    if (comment) at.childNodes.push({ nodeType: 8, data: comment[0].slice(4, -3) })
    else if (close) {
      let to = at
      while (to && to.localName !== close[1].toLowerCase()) to = to.parent
      if (to?.parent) at = to.parent
    } else if (open && !/^(html|head|body)$/i.test(open[1])) {
      const name = open[1].toLowerCase(), attributes = new Map()
      for (const [, key, a, b, c] of open[2].matchAll(/([^\s/>=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) if (!attributes.has(key.toLowerCase())) attributes.set(key.toLowerCase(), decode(a ?? b ?? c ?? ''))
      const el = element(name === 'image' ? 'img' : name, attributes, at)
      at.childNodes.push(el)
      if (RAW.includes(name) && el.namespaceURI === HTML) {
        const inside = rest.slice(open[0].length), end = name === 'plaintext' ? -1 : inside.search(new RegExp(`</${name}`, 'i'))
        el.childNodes.push(textNode(end < 0 ? inside : inside.slice(0, end)))
        rest = end < 0 ? '' : inside.slice(end).replace(/^[^>]*>?/, '')
        continue
      }
      if (!VOID.includes(name)) at = el
    } else if (!open) {
      const text = /^<?[^<]*/.exec(rest)[0]
      at.childNodes.push(textNode(decode(text)))
      rest = rest.slice(text.length)
      continue
    }
    rest = rest.slice((comment ?? close ?? open)[0].length)
  }
  return root
}
const clean = (source, pictures = true) => cleanLetter(parse(source), pictures)

/** Reads the cleaned markup sign by sign. It must be tags in one strict spelling and text without a bracket, nothing else. */
function onlyListed(text) {
  const rest = text.replace(/<(\/?)([^\s<>]+)((?: [^\s=<>]+="[^"<>]*")*)>/g, (_, end, name, attributes) => {
    assert.ok(ELEMENTS.includes(name), `element ${name}`)
    for (const [, key, value] of attributes.matchAll(/ ([^\s=]+)="([^"]*)"/g)) {
      if (key === 'src' && name === 'img') assert.match(value, /^data:image\/(png|jpeg|jpg|gif|webp|avif);base64,[A-Za-z0-9+/=]+$/i, 'the address of a picture')
      else assert.ok(ATTRIBUTES.includes(key), `attribute ${key} of ${name}`)
    }
    return ''
  })
  assert.doesNotMatch(rest, /[<>]/, 'markup that is no listed tag')
}

const folder = new URL('../../tools/ci/letters/', import.meta.url), letters = readdirSync(folder).filter(f => f.endsWith('.html'))
test('there are 35 hostile letters', () => assert.equal(letters.length, 35))
for (const file of letters) {
  test(`the cleaning alone: ${file} keeps no element, attribute or address off the lists`, () => {
    const got = clean(readFileSync(new URL(file, folder), 'utf8'))
    onlyListed(got.text)
    if (file === 'frameset.html') assert.ok(got.empty, 'the text of the letter is shown instead')
    else assert.match(got.text, /Hello Jamie/)
    for (const { to } of got.links) assert.match(String(to), /^(https?:\/\/|mailto:)/)
  })
}

test('comments and noscript go with their content', () => {
  assert.equal(clean('a<!-- <b>x</b> -->b<noscript><p>c</p><!--d--></noscript>e').text, 'abe')
})

test('a picture stays only by its exact address, and only where pictures are allowed', () => {
  const gif = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=', img = src => `<img src="${src}" alt="a &amp; b">`
  assert.equal(clean(img(gif)).text, `<img src="${gif}" alt="a &amp; b">`)
  assert.equal(clean(img(gif), false).text, 'a &amp; b')
  for (const bad of [' ' + gif, '&nbsp;' + gif, '&#xfeff;' + gif, '&#x2003;' + gif, '&#1;' + gif, 'da&#9;ta:image/gif;base64,AAAA', 'data:image/../../x.gif', 'data:image/svg+xml;base64,AAAA',
    'data:text/html;base64,AAAA', 'data:image/gif,x', 'https://a.example/1.gif', 'blob:https://a.example/1', 'cid:1']) assert.equal(clean(img(bad)).text, 'a &amp; b', bad)
})

test('what a letter is made of stays: text, tables, sizes, and the content of a form', () => {
  const got = clean('<form action="https://a.example/"><h1 align="center" style="color:red" class="x">Tea &amp; <b>cake</b></h1><table width="600"><tr><td colspan="2">1 &lt; 2<br></td></tr></table></form>')
  assert.equal(got.text, '<h1 align="center">Tea &amp; <b>cake</b></h1><table width="600"><tr><td colspan="2">1 &lt; 2<br></td></tr></table>')
  assert.equal(got.empty, false)
})

test('links are listed once each, 100 at most, and pictures of the web are counted', () => {
  const got = clean('<a href="https://a.example/">one</a><a href="https://a.example/">one</a><a href="https://a.example/"><img alt="two"></a><img src="//b.example/1.gif"><img srcset="http://b.example/2.gif 1x">')
  assert.deepEqual(got.links.map(l => [l.text, String(l.to)]), [['one', 'https://a.example/'], ['two', 'https://a.example/']])
  assert.equal(got.blocked, 2)
  assert.equal(clean(Array.from({ length: 150 }, (_, i) => `<a href="https://a.example/${i}">x</a>`).join('')).links.length, 100)
})
