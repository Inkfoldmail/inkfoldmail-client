/**
 * The one file that hands HTML to the browser. Everything else builds it with `html` and shows it with `put` or `swap`.
 * A test finds any other way in `src/`.
 */
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

/** Markup that this file built. The private field is the mark: no text, and no object that data can bring, has it. */
class Markup {
  #text
  constructor(text) { this.#text = text }
  toString() { return this.#text }
  static is(value) { return typeof value === 'object' && value !== null && #text in value }
}

function show(value) {
  if (Markup.is(value)) return value.toString()
  if (Array.isArray(value)) return value.map(show).join('')
  if (value == null || typeof value === 'boolean') return ''
  return String(value).replace(/[&<>"']/g, c => ESCAPES[c])
}

/**
 * Builds HTML: html`<b title="${tip}">${text}</b>`. Every value is escaped, except markup from this function and lists, which are
 * taken entry by entry. A value stands between tags or inside a quoted attribute, never in an address (`href`, `src`) that data chose.
 * The page's policy blocks `style="…"`: write `data-style="…"`, and `put` and `swap` set it.
 */
export function html(strings, ...values) {
  let out = strings[0]
  values.forEach((value, i) => {
    if (/=\s*$/.test(strings[i])) throw new TypeError('a value of an attribute needs quotes')
    out += show(value) + strings[i + 1]
  })
  return new Markup(out)
}

/** Takes a text as markup without escaping. Only for a text that stands in our own source. */
export const trusted = text => new Markup(text)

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
