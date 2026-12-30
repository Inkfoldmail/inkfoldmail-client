/**
 * The one file that hands HTML to the browser. Everything else builds it with `html` and shows it with `put` or `swap`.
 * A test finds any other way in `src/`.
 */
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

const ADDRESSES = ['href', 'xlink:href', 'src', 'poster', 'action', 'formaction', 'srcset', 'data', 'ping', 'background']

/** Markup that this file built. The private field is the mark: no text, and no object that data can bring, has it. */
class Markup {
  #strings
  #values
  #text
  constructor(strings, values) {
    this.#strings = strings
    this.#values = values
    this.#text = join(strings, values, 'text')
  }
  toString() { return this.#text }
  /** The same markup as attributes. It is read again, because a value that was harmless between tags is not harmless here. */
  attributes() { return join(this.#strings, this.#values, 'tag') }
  static is(value) { return typeof value === 'object' && value !== null && #text in value }
}

/** A value that `address`, `color` or `letterFrame` looked at. */
class Checked {
  #kind
  #text
  constructor(kind, text) {
    this.#kind = kind
    this.#text = text
  }
  toString() { return this.#text }
  static is(value, kind) { return typeof value === 'object' && value !== null && #kind in value && value.#kind === kind }
}

/** Joins the parts and follows where each value stands: between tags (`text`), inside one (`tag`), or inside quotes (the quote). */
function join(strings, values, start) {
  let out = '', place = start, name = '', from = 0, open = 0 // `open`: where the tag, or the part of it after its last quote, begins
  const read = part => {
    for (const c of part) {
      if (place === 'text') { if (c === '<') { place = 'tag'; open = out.length } }
      else if (place !== 'tag') { if (c === place) { place = 'tag'; open = out.length + 1 } }
      else if (c === '>') {
        if (start === 'tag') throw new TypeError('attributes cannot end their tag')
        place = 'text'
      } else if (c === '"' || c === "'") {
        place = c
        name = /(?:^|(?:^|[^\s=])\s+)([^\s"'<>/=]+)\s*=\s*$/.exec(out.slice(open))?.[1].toLowerCase()
        if (!name) throw new TypeError('a quote in a tag begins the value of an attribute')
        from = out.length + 1
      }
      out += c
    }
  }
  const quoted = value => {
    if (Markup.is(value)) throw new TypeError(`${name} takes a value, not markup`)
    if (name === 'style' || name.startsWith('on')) throw new TypeError(`${name} takes no value`)
    // `srcdoc` is a whole page.
    if (name === 'srcdoc' && !(Checked.is(value, 'letter') && out.length === from)) throw new TypeError('srcdoc takes no value but the one that letterFrame makes')
    if (ADDRESSES.includes(name) && !(Checked.is(value, 'address') && out.length === from)) throw new TypeError(`${name} takes one whole address() and no plain value`)
    if (name === 'data-style' && !Number.isFinite(value) && !Checked.is(value, 'color')) throw new TypeError('data-style takes numbers and color()')
  }
  // Only whole attributes: after a space that does not follow a `=`, and from a name on. So no name is spread over two pieces.
  const attributes = text => {
    if (!text) return
    if (!(start === 'tag' && out === '') && !/[^\s=]\s+$/.test(out)) throw new TypeError('attributes stand after a space')
    if (!/^[a-z]/i.test(text)) throw new TypeError('attributes begin with a name')
    const quote = Math.max(text.lastIndexOf('"'), text.lastIndexOf("'"))
    if (quote >= 0) open = out.length + quote + 1
    out += text
  }
  const show = value => {
    if (Array.isArray(value)) return value.forEach(show)
    if (place !== 'text' && place !== 'tag') quoted(value)
    if (value == null || typeof value === 'boolean' || value === '') return
    if (Markup.is(value)) { if (place === 'tag') attributes(value.attributes()); else out += value }
    else if (place === 'tag') throw new TypeError('a value inside a tag needs quotes')
    else out += String(value).replace(/[&<>"']/g, c => ESCAPES[c])
  }
  strings.forEach((part, i) => {
    read(part)
    if (i < values.length) show(values[i])
  })
  if (place !== start) throw new TypeError('a tag or a quote is not closed')
  return out
}

/**
 * Builds HTML: html`<b title="${tip}">${text}</b>`. Every value is escaped, except markup from this function and lists, which are
 * taken entry by entry. A value stands between tags or inside quotes. In a tag and outside quotes only attributes from this function
 * may stand, after a space: html`<input ${html`required`}>`. An address (`href`, `src` and the like) takes only what `address` returned;
 * `style` and `on…` take no value, and `srcdoc` only the one of `letterFrame`.
 * Write `data-style="…"` for `style="…"`, which the page's policy blocks; `put` and `swap` set it. It takes numbers and `color`.
 * What does not fit is a `TypeError`.
 */
export const html = (strings, ...values) => new Markup(strings, values)

/** Takes a text as markup without escaping. Only for a text that stands in our own source. */
export const trusted = text => new Markup([text], [])

/**
 * Checks an address for a link or a picture: one of the web, of mail, of a file in this window (`blob:`), or one of our own files.
 * @returns {Checked|null} `null` for every other: show the text without a link
 */
export function address(text) {
  if (typeof text !== 'string') return null
  if (/^style\/assets\/[\w-]+\.\w+$/.test(text)) return new Checked('address', text)
  const url = URL.parse(text)
  return url && ['https:', 'http:', 'mailto:', 'blob:'].includes(url.protocol) ? new Checked('address', url.href) : null
}

/** Checks a colour for `data-style`: `#9278df`. */
export function color(text) {
  if (!/^#[0-9a-f]{3,8}$/i.test(text)) throw new TypeError('not a colour')
  return new Checked('color', text)
}

function built(markup) {
  if (!Markup.is(markup)) throw new TypeError('not built with html')
  return markup.toString()
}

function setStyles(root) {
  for (const el of root.querySelectorAll('[data-style]')) el.style.cssText = el.dataset.style
}

/** Replaces what is inside `el`. */
export function put(el, markup) {
  el.innerHTML = built(markup)
  setStyles(el)
}

/** Replaces `el` itself. */
export function swap(el, markup) {
  const box = document.createElement('template')
  box.innerHTML = built(markup)
  setStyles(box.content)
  el.replaceWith(box.content)
}

/**
 * `address` for what a stranger wrote: the web and mail only, not our own files and nothing of this window. It looks at the text as it
 * stands: white space or a control sign before or in the scheme refuses it.
 */
export const link = text => /^(https?:\/\/|mailto:)/i.test(text) ? address(text) : null

// The policy of the frame's own document. It comes on top of the page's, so it can only forbid more: our own host, too, gets no request.
const LETTER_HEAD = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; base-uri 'none'; form-action 'none'"></head><body bgcolor="#ffffff" text="#19233d"><font face="sans-serif">`
// What a cleaned letter can have. Everything else goes with its whole content, so a new element of the browsers is out until it is listed.
const LETTER_ELEMENTS = ['a', 'abbr', 'address', 'article', 'aside', 'b', 'bdi', 'bdo', 'big', 'blockquote', 'br', 'caption', 'center', 'cite', 'code', 'col', 'colgroup',
  'dd', 'del', 'dfn', 'div', 'dl', 'dt', 'em', 'figcaption', 'figure', 'font', 'footer', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'i', 'ins', 'kbd', 'li',
  'main', 'mark', 'nav', 'ol', 'p', 'pre', 'q', 's', 'samp', 'section', 'small', 'span', 'strike', 'strong', 'sub', 'sup', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead',
  'time', 'tr', 'tt', 'u', 'ul', 'var', 'wbr']
/** Of these only the content stays: a newsletter can stand in a form as a whole. */
const LETTER_WRAPPERS = ['button', 'fieldset', 'form', 'label', 'legend', 'map', 'picture']
const LETTER_ATTRIBUTES = ['align', 'alt', 'border', 'cellpadding', 'cellspacing', 'colspan', 'dir', 'height', 'lang', 'nowrap', 'rowspan', 'size', 'start', 'title', 'valign', 'width']
const LETTER_VOID = ['br', 'col', 'hr', 'img', 'wbr']
const LETTER_PICTURE = /^data:image\/(png|jpe?g|gif|webp|avif);base64,[a-z0-9+/=\r\n]+$/i
const LETTER_LINKS = 100

const escaped = text => text.replace(/[&<>"']/g, c => ESCAPES[c])

/**
 * Writes a letter anew from its parsed tree. Nothing of the letter's own markup is copied: a tag is written here or it is not there, and
 * every text and value is escaped. So it does not matter how a frame would have read the original.
 * @param {Node} root the parsed `body`. The parser has scripts off, as the frame has
 * @param {boolean} pictures whether pictures inside the letter (`data:`) are shown
 */
export function cleanLetter(root, pictures) {
  const links = []
  let text = '', blocked = 0, empty = true
  const walk = node => {
    if (node.nodeType === 3) {
      if (node.data.trim()) empty = false
      text += escaped(node.data)
    }
    if (node.nodeType !== 1) return
    const name = node.localName, value = key => node.getAttribute(key) ?? ''
    if (name === 'a' || name === 'area') {
      const to = link(value('href')), title = (node.textContent.trim() || value('alt') || node.querySelector('img')?.getAttribute('alt') || '').replace(/\s+/g, ' ').slice(0, 200)
      if (to && links.length < LETTER_LINKS && !links.some(l => String(l.to) === String(to) && l.text === title)) links.push({ text: title, to })
    }
    const attributes = () => LETTER_ATTRIBUTES.filter(key => node.hasAttribute(key)).map(key => ` ${key}="${escaped(value(key))}"`).join('')
    if (name === 'img') {
      const src = value('src')
      if (pictures && LETTER_PICTURE.test(src)) {
        text += `<img src="${src}"${attributes()}>`
        empty = false
      } else {
        if (/^\s*(https?:)?\/\//i.test(src || value('srcset'))) blocked++
        text += escaped(value('alt'))
      }
      return
    }
    const listed = LETTER_ELEMENTS.includes(name)
    if (!listed && !LETTER_WRAPPERS.includes(name)) return
    if (listed) text += `<${name}${attributes()}>`
    if (LETTER_VOID.includes(name)) return
    node.childNodes.forEach(walk)
    if (listed) text += `</${name}>`
  }
  root.childNodes.forEach(walk)
  return { text, links, blocked, empty }
}

/**
 * Shows the HTML of a letter. This is the one place for HTML that we did not write, and it never gets into our own document.
 * Three walls hold it, and none may go because of the others: `cleanLetter`; `sandbox=""` (no script, no origin, no form, no window, no
 * navigation of ours); and the policy above. Colours go as well: styles are blocked, and half of a letter's colours could be dark on dark.
 * @returns {{frame: Markup, links: {text: string, to: Checked}[], blocked: number, empty: boolean}} a link does nothing inside the
 *   frame, so `links` has the first 100 to show beside it; `blocked` counts the pictures that the letter wanted from the web
 */
export function letterFrame(source, pictures) {
  const { text, ...rest } = cleanLetter(new DOMParser().parseFromString(source, 'text/html').body, pictures)  // the parser runs and loads nothing
  const letter = new Checked('letter', LETTER_HEAD + text)
  return {
    ...rest,
    frame: html`<iframe title="The letter" sandbox="" referrerpolicy="no-referrer" srcdoc="${letter}" data-style="display:block;box-sizing:border-box;width:100%;height:60vh;border:1px solid var(--line);border-radius:12px;background:#fff"></iframe>`,
  }
}
