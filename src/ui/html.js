/**
 * The one file that hands HTML to the browser. Everything else builds it with `html` and shows it with `put` or `swap`.
 * A test finds any other way in `src/`.
 */
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

const ADDRESSES = ['href', 'xlink:href', 'src', 'poster', 'action', 'formaction']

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

/** A value that `address` or `color` looked at. */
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
  let out = '', place = start, name = '', from = 0
  const read = part => {
    for (const c of part) {
      if (place === 'text') { if (c === '<') place = 'tag' }
      else if (place !== 'tag') { if (c === place) place = 'tag' }
      else if (c === '>') {
        if (start === 'tag') throw new TypeError('attributes cannot end their tag')
        place = 'text'
      } else if (c === '"' || c === "'") {
        place = c
        name = /([^\s"'<>/=]+)\s*=\s*$/.exec(out.slice(-80))?.[1].toLowerCase() ?? ''
        from = out.length + 1
      }
      out += c
    }
  }
  const quoted = value => {
    if (Markup.is(value)) throw new TypeError(`${name} takes a value, not markup`)
    if (ADDRESSES.includes(name) && !(Checked.is(value, 'address') && out.length === from)) throw new TypeError(`${name} takes one whole address() and no plain value`)
    if (name === 'data-style' && !Number.isFinite(value) && !Checked.is(value, 'color')) throw new TypeError('data-style takes numbers and color()')
  }
  const show = value => {
    if (Array.isArray(value)) return value.forEach(show)
    if (place !== 'text' && place !== 'tag') quoted(value)
    if (value == null || typeof value === 'boolean' || value === '') return
    if (Markup.is(value)) out += place === 'tag' ? value.attributes() : value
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
 * may stand: html`<input ${html`required`}>`. An address (`href`, `src` and the like) takes only what `address` returned.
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
