// Dialogs, the sign-in gate, the courier's flight and the notice at the foot of the window.
import { html, put, swap } from './html.js'
import { brand, btn, ic, reduced, scene, tool } from './parts.js'
import { run } from './courier.js'

const $ = s => document.querySelector(s)
let kind = '', lastFocus = null, onDismiss = null, flight = null, timer, undo = null

/** The kind of the open dialog, or an empty text. */
export const dialogOpen = () => kind

function open(name, content, dismissed = null) {
  if (!kind) lastFocus = document.activeElement
  kind = name
  onDismiss = dismissed
  put($('#panel'), content)
  $('#app').inert = $('#chooser').inert = true
}

/**
 * Opens a dialog. `name` is also its class: `compact`, `writer`, `drawer`, `lightbox`. `dismissed` runs instead of closing when the
 * member leaves it by Escape, by its cross or by a click beside it.
 */
export function show(title, content, name = '', dismissed = null) {
  open(name || 'dialog', html`<div class="shade"><div class="dialog ${name}" role="dialog" aria-modal="true" aria-label="${title}"><div class="dialoghead"><h2>${title}</h2>${tool('close', 'x', 'Close')}</div>${content}</div></div>`, dismissed)
  const panel = $('#panel')
  // Let long forms scroll without pushing their submit buttons off screen.
  const editor = panel.querySelector('.dialoghead + form'), foot = editor?.querySelector('.foot')
  if (foot) {
    const fields = document.createElement('div')
    fields.className = 'fields'
    while (editor.firstChild !== foot) fields.append(editor.firstChild)
    editor.insertBefore(fields, foot)
  }
  const mobile = document.body.classList.contains('mobile')
  const target = (!mobile && panel.querySelector('input:not([type=hidden]):not([type=file]),textarea')) || panel.querySelector('.dialoghead button')
  target?.focus({ preventScroll: true })
}

/** Opens the full page of signing in, joining and recovery. It cannot be dismissed: only `close` ends it. */
export function showGate(title, text, content, dark) {
  hideToast()
  open('gate', html`<div class="gate" role="dialog" aria-modal="true" aria-label="${title}"><div class="gateBox">
  <div class="gateArt">${scene(dark ? 'flight-night' : 'flight-day')}<span>${brand()}</span></div>
  <div class="authBody"><div class="authHead">${brand()}${gateTheme(dark)}</div>
  <h1>${title}</h1><p>${text}</p>
  ${content}
  </div></div></div>`, () => {})
  $('#panel').querySelector('input:not([readonly]),.authBody button')?.focus({ preventScroll: true })
}

const gateTheme = dark => btn('gateTheme', ic(dark ? 'sun' : 'moon'), 'tool', dark ? 'Day mode' : 'Night mode')

/** Changes the gate's art and its button, and leaves what the member typed. */
export function gateDark(dark) {
  swap($('.gateArt .watercolour'), scene(dark ? 'flight-night' : 'flight-day'))
  swap($('.authHead [data-do=gateTheme]'), gateTheme(dark))
  $('.authHead [data-do=gateTheme]').focus({ preventScroll: true })
}

export function close() {
  if (flight) return land()
  put($('#panel'), html``)
  kind = ''
  onDismiss = null
  $('#app').inert = $('#chooser').inert = false
  // The window may have been drawn again below the dialog: then the button that opened it is a new one.
  const opener = lastFocus?.isConnected ? lastFocus : [...document.querySelectorAll('#app button')].find(el => el.dataset.do === lastFocus?.dataset?.do)
  opener?.focus({ preventScroll: true })
  lastFocus = null
}

export const dismiss = () => onDismiss ? onDismiss() : close()

/**
 * The courier: a letter folds into Ori and Tsuru carries it away, or the other way round. Without motion `done` runs at once.
 * The film says nothing about a letter: `note` has to be the state that is known, and `done` must not change it.
 * @param {{incoming?: boolean, name: string, subject: string, text: string, note: string, dark: boolean, still?: boolean}} letter
 *   `name` is the first name of the other person; `still` when the member switched the flights off
 * @param {() => void} done
 * @param {() => void} [recall] what "Undo" does; without it there is no such button
 */
export function fly({ incoming = false, name, subject, text, note, dark, still = false }, done, recall) {
  if (reduced() || still) return done()
  hideToast()
  const words = text.trim().replace(/\s+/g, ' ')
  const lines = [subject.slice(0, 32), ...words.match(/.{1,26}(?:\s|$)|.{1,26}/g) || []]
  open('flight', html`<div class="shade passage"><div class="journey" role="dialog" aria-modal="true" aria-label="${incoming ? 'Receiving a letter' : 'Sending a letter'}">
	 <canvas width="960" height="600" aria-label="${incoming ? 'Tsuru delivers Ori, who unfolds into a letter' : 'Your letter folds into Ori and Tsuru carries it away'}"></canvas>
	 <div class="flightFoot"><div><h2>${incoming ? 'A letter from ' + name : 'On its way to ' + name}</h2><small>${note}</small></div>${recall && btn('undoFlight', 'Undo', 'textlink')}${btn('skipFlight', 'Skip', 'secondary')}</div>
	 </div></div>`)
  const mine = flight = { done, recall }
  $('#panel button').focus({ preventScroll: true })
  const finish = () => { if (flight === mine) land() }
  run($('#panel canvas'), incoming, { title: (incoming ? 'From ' : 'For ') + name, lines }, finish, dark)
  setTimeout(finish, 8500)
}

/** Ends the flight. */
export function land(undone = false) {
  const { done, recall } = flight
  flight = null
  close()
  if (undone && recall) recall()
  else done()
}

/** Says something at the foot of the window. `restore` adds a button that runs it. */
export function toast(text, restore = null, duration = 4000, label = 'Undo') {
  clearTimeout(timer)
  undo = restore
  put($('#notice'), html`<div>${text}${restore && btn('undo', label)}</div>`)
  timer = setTimeout(hideToast, duration)
}

function hideToast() {
  clearTimeout(timer)
  undo = null
  put($('#notice'), html``)
}

/** Runs the button of the notice. */
export function runUndo() {
  const run = undo
  hideToast()
  run?.()
}

/** Keeps Tab inside the open dialog. */
export function holdTab(e) {
  const stops = [...$('#panel').querySelectorAll('button,input,select,textarea,[tabindex="0"]')].filter(el => el.getClientRects().length && !el.disabled)
  if (!stops.length) return
  if (e.shiftKey && document.activeElement === stops[0]) { e.preventDefault(); stops.at(-1).focus() }
  else if (!e.shiftKey && document.activeElement === stops.at(-1)) { e.preventDefault(); stops[0].focus() }
}
