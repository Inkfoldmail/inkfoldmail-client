// The small parts that every screen is made of, as the prototype draws them (`client.js`, `workspace.js`, `access.js`).
import { address, color, html, trusted } from './html.js'
import { symbols } from './icons.js'

/** A text from outside with a mark in place of each character that turns the direction of what follows, and of each other control character. */
export const visible = text => (text ?? '').replace(/(?!\s)\p{Cc}|[\u202a-\u202e\u2066-\u2069]/gu, '\ufffd')

/** The address of one of our own files. */
export const asset = file => address('style/assets/' + file)
export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches
export const colors = ['#9278df', '#f0a255', '#34ae91', '#da7895', '#6587dc'].map(color)
export const friends = { mochi: 'Mochi', pip: 'Pip', maple: 'Maple', luna: 'Luna' }

export const ic = (name, n = 19) => html`<svg width="${n}" height="${n}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${trusted(symbols[name])}</svg>`

/** A button. `action` is `name` or `name:value`; `src/app/registry.js` says who answers it. */
export const btn = (action, content, cls = '', tip = '') => html`<button type="button" data-do="${action}" class="${cls}" ${tip && html`aria-label="${tip}" title="${tip}"`}>${content}</button>`
export const tool = (action, icon, title, cls = '') => btn(action, ic(icon), `tool ${cls}`, title)
export const option = (action, icon, name, checked = false) => btn(action, [ic(icon), name, checked && ic('check')], 'option')

// Fields of a form. `props` is markup: html`required maxlength="25"`.
export const field = (title, name, value = '', type = 'text', props = '') => html`<label>${title}<input type="${type}" name="${name}" value="${value}" ${props}></label>`
export const select = (title, name, options, value) => html`<label>${title}<select name="${name}">${options.map(([k, v]) => html`<option value="${k}" ${String(k) === String(value) && html`selected`}>${v}</option>`)}</select></label>`
export const flag = (name, text, on = false) => html`<label class="flag"><input type="checkbox" name="${name}" ${on && html`checked`}>${text}</label>`
export const submit = title => html`<button class="primary" type="submit">${title}</button>`

export const ori = () => html`<img class="ori" src="${asset(reduced() ? 'still.svg' : 'ori.svg')}" alt="Ori">`
export const brand = () => html`<div class="brand">${ori()}<span>Inkfoldmail</span></div>`
export const paper = (key, description = '') => html`<img class="cutout ${key}" src="${asset(key + '.webp')}" alt="${description}">`
export const callout = (headline, text, key = 'ori') => html`<div class="callout">${key === 'ori' ? ori() : paper(key)}<div><strong>${headline}</strong><small>${text}</small></div></div>`

/** A film, or its still picture where the member wants less motion. */
export function scene(key, description = '') {
  const still = asset(key + '.webp')
  return reduced() ? html`<img class="watercolour" src="${still}" alt="${description}">`
    : html`<video class="watercolour" muted playsinline autoplay loop disablepictureinpicture poster="${still}" src="${asset(key + '.mp4')}" aria-label="${description}"></video>`
}

/** An empty place: a paper friend, a title, a line and perhaps a button. `card` is a scene above it. */
export const illustration = (title, text, friend, action = '', label = '', card = '') => html`<div class="empty">${card && html`<div class="little-card">${card}</div>`}<div class="vignette">${paper(friend)}<i>✧</i><i>✦</i></div><h3>${title}</h3><p>${text}</p>${action && btn(action, label, 'secondary')}</div>`

/** The pictures of the sample people by address. The server has no portraits, so everybody else gets the initials. */
export const portraits = new Map()

export const avatar = ({ name, address: mail }, size = 40) => portraits.has(mail)
  ? html`<img class="avatar" src="${asset(portraits.get(mail))}" width="${size}" height="${size}" alt="">`
  : html`<span class="avatar" data-style="width:${size}px;height:${size}px">${name.split(' ').map(w => [...w][0]).join('').slice(0, 2)}</span>`
