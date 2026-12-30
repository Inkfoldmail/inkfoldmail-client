// Writing and sending: the editor, the folders Drafts and Scheduled, and in Sent the letters whose way is not over. Ported from the
// prototype (`compose`, `composerExtras`, `editorBody`, `formatText`, `dispatch`, `mailRow` and `reader`).
import { html, put } from '../../ui/html.js'
import { avatar, btn, callout, field, ic, illustration, select, submit, tool } from '../../ui/parts.js'
import { close, dialogOpen, fly, show, toast } from '../../ui/dialog.js'
import { createButton, find, isMobile, quietReader, render, renderSearch } from '../../app/frame.js'
import { onAction, onPane, onStart, onSubmit, pane, refused } from '../../app/registry.js'
import { change, onForget, state, visit } from '../../app/state.js'
import { LIMITS } from '../../port/port.js'
import { createOutbox, firstDrafts } from './outbox.js'
import { canSendAgain, canUndo, forwardOf, letterOf, people, refusal, replyTo, rich, words } from './letter.js'

const $ = s => document.querySelector(s)
const FOLDERS = ['Sent', 'Scheduled', 'Drafts'], KEEP = { keep: true }
/** How long a letter waits for "Undo": the flight, and the notice after it. */
const UNDO_SECONDS = 15
const limits = () => state.me.limits ?? LIMITS
const seconds = () => Math.floor(Date.now() / 1000)

let port, outbox
/** The letter in the editor: `{ id, form, files, changed, busy }`, with the id of its draft if it has one. */
let writing = null
/** In each folder the id of the letter that is open beside the list. */
let picked = {}
/** Names by address, from the first drafts and the letters that the member answered. */
let names = new Map()
let drawn = 0
/** The letter whose flight or notice is on the screen: `{ id, notice }`. */
let told = null

/** Begins with an empty outbox over this port. The check in the browser hands in a fake server of its own. */
export function open(given, drafts = []) {
  port = given
  outbox = createOutbox(port, drafts)
  writing = null
  picked = {}
  names = new Map(drafts.flatMap(d => d.people ?? []).map(p => [p.address, p.name]))
  count()
}

const planned = row => row.planned && row.state === 'held'
const rowsOf = folder => folder === 'Drafts' ? outbox.drafts() : outbox.rows().filter(row => planned(row) === (folder === 'Scheduled'))
const current = () => {
  const rows = rowsOf(state.folder), own = rows.find(r => r.id === picked[state.folder])
  return own ?? (state.folder === 'Sent' ? undefined : rows[0])
}

function count() {
  drawn = outbox.version
  change({ counts: { ...state.counts, Drafts: outbox.drafts().length, Scheduled: rowsOf('Scheduled').length } })
}

/** Draws again after an answer that came by itself: the focus stays on its button, and nobody loses the search field. */
function redraw() {
  count()
  const focused = document.activeElement, name = focused?.dataset?.do
  if (focused?.id === 'search') return renderSearch()
  render()
  if (name && document.activeElement === document.body) focus(name)
}

const focus = (...actions) => [...document.querySelectorAll('#app button')].find(el => actions.includes(el.dataset.do))?.focus({ preventScroll: true })

/** Opens a folder with this letter. */
function goTo(folder, id) {
  picked[folder] = id
  change({ view: 'mail', folder, query: '', detail: true, foldersOpen: state.foldersOpen || folder === 'Scheduled', letter: null })
  redraw()
  focus(isMobile() ? 'back' : 'openOwn:' + id)
}

// The words for people and times.

const firstName = ({ name, address }) => (name || address.split('@')[0]).split(' ')[0]
const nameOf = p => p.name || p.address
const timings = s => new Date(s * 1000).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
const localDate = s => new Date(s * 1000 - new Date(s * 1000).getTimezoneOffset() * 60000).toISOString().slice(0, 16)
function stamp(s) {
  const at = new Date(s * 1000), midnight = new Date().setHours(0, 0, 0, 0)
  return at >= midnight ? at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : at.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

/** What the list and the page show of a draft or of a letter on its way. A letter of another device has no text here. */
function shown(item) {
  if (item.state && !item.letter) return { subject: 'A letter from another device', body: '', to: [], cc: [], bcc: [], files: [], away: true }
  if (item.state) return { ...item.letter, body: item.letter.text, files: item.letter.attachments ?? [] }
  return { ...item, to: people(item.to, names), cc: people(item.cc, names), bcc: people(item.bcc, names) }
}

// The lists.

function row(item) {
  const { to, subject, body, files, away } = shown(item), on = !isMobile() && current()?.id === item.id
  const snippet = !item.state ? body.replace(/(\*\*|__|~~|\*)/g, '') : planned(item) ? timings(item.holdUntil) : words(item).short
  return html`<div class="row ${on ? 'sel' : ''}">
 ${btn('openOwn:' + item.id, html`${avatar(to[0] ?? state.me, 39)}<span class="summary"><span class="from"><strong>${away ? 'To: Not known here' : to.length ? 'To: ' + nameOf(to[0]) : 'No recipient'}</strong><time>${stamp(item.made ?? item.updated)}</time></span><span class="subject">${files.length > 0 && ic('paperclip', 14)}${subject || '(No subject)'}</span><span class="snippet">${snippet}</span></span>`, 'openMail')}</div>`
}

const EMPTY = {
  Scheduled: ['Nothing scheduled', 'Choose Send later when you write a letter.', 'tsuru', 'compose', 'Write a letter'],
  Drafts: ['A fresh page', 'Starting a letter? Your drafts will be here.', 'sumi', 'compose', 'Write a letter'],
}

const list = folder => () => {
  const rows = rowsOf(folder).map(row)
  return section(folder, rows.length ? rows : illustration(...EMPTY[folder]))
}

const section = (title, content) => html`<section class="inbox pane"><div class="listhead mailhead"><h1 title="${title}"><button class="accountTitle" data-do="accounts" aria-label="Switch inbox"><span>${title}</span>${ic('chevron-down', 16)}</button></h1><div class="actions">${tool('askStates', 'refresh-cw', 'Check again')}${tool('filters', 'list-filter', 'Inbox tools')}${isMobile() && createButton('mobileCreate primary')}</div></div>${isMobile() && find()}<div class="scroll mails">${content}</div></section>`

onPane('mail.list:Drafts', list('Drafts'))
onPane('mail.list:Scheduled', list('Scheduled'))
// The server's sent letters are drawn by the general list, which places these rows above them.
onPane('mail.list:Sent', () => {
  const rows = rowsOf('Sent').map(row)
  if (!rows.length) return null
  return pane('mail.list')?.(rows) ?? section('Sent', rows)
})

// The page beside the list.

function note(item) {
  if (planned(item)) return html`<div class="queueNote">${ic('clock-3', 18)}<span>Sends ${timings(item.holdUntil)}</span>${item.letter && btn('sendNow:' + item.id, 'Send now', 'textlink')}${btn('undoSend:' + item.id, 'Cancel send', 'textlink')}</div>`
  return html`<div class="queueNote" role="status">${ic(item.state === 'delivered' ? 'check' : 'clock-3', 18)}<span>${words(item).long}${item.sentAgain && ' You sent it again.'}</span>${canUndo(item) && btn('undoSend:' + item.id, 'Undo', 'textlink')}${canSendAgain(item) && btn('sendAgain:' + item.id, 'Send again', 'textlink')}</div>`
}

function page() {
  const item = current()
  if (!item) return quietReader()
  const { to, cc, bcc, subject, body, files, away } = shown(item), draft = !item.state
  const rows = rowsOf(state.folder), n = rows.indexOf(item), beside = step => 'openOwn:' + rows[(n + step + rows.length) % rows.length].id
  const all = people => people.map(nameOf).join(', ')
  return html`<section class="reader pane"><div class="utilities">${isMobile() && tool('back', 'chevron-left', 'Back to messages')}${draft && tool('dropDraft:' + item.id, 'trash-2', 'Delete draft')}${draft && !isMobile() && html`<span class="divider"></span>`}${btn('ai', [ic('sparkles', 17), 'Ask Ori'], 'ask')}${!isMobile() && html`<div class="pager"><time>${n + 1} of ${rows.length}</time>${tool(beside(-1), 'chevron-left', 'Previous message')}${tool(beside(1), 'chevron-right', 'Next message')}</div>`}</div>
<div class="scroll letter"><article><div class="headline"><h1>${subject || '(No subject)'}</h1></div>
<div class="sender"><div class="identity">${avatar(state.me, 44)}<span><strong>${state.me.name}</strong><small>${away ? 'The device that sent it knows to whom' : 'To ' + (all(to) || 'nobody yet')}</small></span></div><time>${stamp(item.made ?? item.updated)}</time></div>
<div class="deliveryMeta">${draft ? html`<div class="letterMeta">${ic('file-text', 14)}${KEPT}</div>` : note(item)}${cc?.length > 0 && html`<small>Cc ${all(cc)}</small>`}${bcc?.length > 0 && html`<small>Bcc ${all(bcc)}</small>`}</div><div class="copy"><p>${rich(body)}</p></div>
${files.length > 0 && html`<div class="files">${files.map(f => html`<span class="fileChip">${ic('paperclip', 15)} ${f.name}</span>`)}</div>`}</article></div>${draft && html`<div class="replies">${btn('editDraft:' + item.id, [ic('square-pen', 17), 'Edit draft'], 'secondary')}</div>`}
</section>`
}

onPane('mail.page:Drafts', page)
onPane('mail.page:Scheduled', page)
// A letter of the server that is open belongs to the general page.
onPane('mail.page:Sent', () => state.letter ? null : page())

onAction('openOwn', id => {
  picked[state.folder] = id
  change({ detail: true, letter: null })
})

// The editor.

const KEPT = 'Drafts stay on this device until you close this window'
const SEND = [ic('send', 17), 'Send'], SCHEDULE = [ic('clock-3', 17), 'Schedule']
const fileButtons = files => html`${files.map((file, i) => btn('detach:' + i, html`${ic('paperclip', 15)}<span>${file.name}</span>${ic('x', 15)}`, 'fileChip', 'Remove ' + file.name))}`

function editor(body = '') {
  const tools = [['bold', html`<b>B</b>`, 'Bold'], ['italic', html`<i>I</i>`, 'Italic'], ['underline', html`<u>U</u>`, 'Underline'], ['strike', html`<s>S</s>`, 'Strikethrough'], ['bullet', ic('list', 17), 'Bullet list'], ['sign', ic('pen-line', 17), 'Insert signature'], ['preview', ic('eye', 17), 'Preview formatting']]
  // "Encrypt body" waits for its card (N9): it cannot be ticked, so that nobody relies on it.
  return html`<div class="editor"><div class="formats">${tools.map(([key, sign, name]) => btn('format:' + key, sign, '', name))}</div><textarea aria-label="Message" name="body" rows="5" placeholder="Write a message…" required>${body}</textarea><div class="preview copy" hidden></div></div><div class="sealBar"><label class="flag"><input type="checkbox" name="secure" disabled>Encrypt body</label>${btn('securityInfo', ic('circle-help', 17), 'tool', 'About encryption')}</div><small id="sealInfo" hidden>Not built yet. This letter goes out like ordinary mail.</small>`
}

/** Opens the editor. A letter that is open in it already becomes a draft first. */
export function write(data = {}) {
  if (dialogOpen() === 'gate') return
  if (writing?.busy) return toast(BUSY)
  if (dialogOpen() === 'writer' && writing?.changed) save()
  writing = { id: data.id, files: [...data.files ?? []], changed: false, busy: false }
  const { address } = state.me
  show(data.heading || 'New message', html`<form id="composeForm">${select('From', 'sender', [[address, address]], address)}${field('To', 'to', data.to, 'email', html`list="addresses" multiple required`)}<datalist id="addresses">${[...names].map(([known, name]) => html`<option value="${known}">${name}</option>`)}</datalist><div class="extras">${btn('copies', 'Cc / Bcc', 'textlink')}${btn('attach', [ic('paperclip', 16), 'Attach'], 'textlink')}${btn('schedule', [ic('clock-3', 16), 'Send later'], 'textlink')}</div>
 <div class="copies" ${!data.cc && !data.bcc && html`hidden`}>${field('Cc', 'cc', data.cc, 'email', html`multiple`)}${field('Bcc', 'bcc', data.bcc, 'email', html`multiple`)}</div>
 <input id="upload" type="file" multiple hidden><div id="attached">${fileButtons(writing.files)}</div>
 <div class="schedule" hidden>${field('Send at local time', 'when', localDate(seconds() + 3600), 'datetime-local')}<label class="quick"><input type="checkbox" name="soon"> In 15 seconds instead</label><small>We send it at this time. At most 7 days ahead.</small></div>${field('Subject', 'subject', data.subject)}${editor(data.body)}
<div class="writing">${btn('improve', [ic('sparkles', 17), 'Polish with Ori'], 'textlink')}${btn('saveDraft', 'Save draft', 'textlink')}</div><div class="foot"><small>${KEPT}</small>${submit(SEND)}</div></form>`, 'writer', leave)
  writing.form = $('#composeForm')
}

const BUSY = 'Your letter is on its way to the server. One moment.'
const read = () => {
  const { to, cc, bcc, subject, body } = Object.fromEntries(new FormData(writing.form))
  return { to, cc, bcc, subject, body, files: writing.files }
}
const save = () => outbox.keep(read(), writing.id)

/** Something else took the editor's place, such as a page over the whole window. The form still has what was typed: it becomes a draft. */
function rescue() {
  if (!writing || writing.busy || writing.form.isConnected) return
  if (writing.changed) save()
  writing = null
  redraw()
}

function saveAndShow() {
  const { id } = save()
  writing = null
  close()
  goTo('Drafts', id)
  toast('Draft saved')
}

/** Escape, the cross, or a click beside the editor. */
function leave() {
  if (writing.busy) return toast(BUSY)
  if (writing.changed) return saveAndShow()
  writing = null
  close()
}

onAction('compose', () => write())
onAction('editDraft', id => write({ heading: 'Edit draft', ...outbox.draft(id) }))
onAction('dropDraft', id => {
  const draft = outbox.draft(id)
  outbox.drop(id)
  change({ detail: false })
  count()
  toast('Draft deleted', () => { outbox.keep(draft, id, draft.own); goTo('Drafts', id) })
})
onAction('saveDraft', () => { if (!$('[name=to]').value || $('[name=to]').reportValidity()) saveAndShow() }, KEEP)
onAction('copies', () => {
  const box = $('.copies'), filled = [...box.querySelectorAll('input')].some(el => el.value)
  // Hidden, a wrong address would stop the letter without a word, and a right one would get it unseen.
  box.hidden = !box.hidden && !filled
}, KEEP)
onAction('schedule', () => {
  const box = $('.schedule')
  box.hidden = !box.hidden
  put($('#composeForm [type=submit]'), html`${box.hidden ? SEND : SCHEDULE}`)
}, KEEP)
onAction('securityInfo', () => { $('#sealInfo').hidden = !$('#sealInfo').hidden }, KEEP)
onAction('attach', () => $('#upload').click(), KEEP)
onAction('detach', i => {
  writing.files.splice(+i, 1)
  filesChanged()
  $('[data-do=attach]').focus()
}, KEEP)
onAction('format', format, KEEP)

function filesChanged() {
  writing.changed = true
  put($('#attached'), fileButtons(writing.files))
}

async function attach(input) {
  const mine = writing, chosen = [...input.files]
  input.value = ''
  if ([...mine.files.map(f => f.bytes.length), ...chosen.map(f => f.size)].reduce((a, b) => a + b, 0) > limits().uploadBytes) return toast('The files of a letter can have 72 MB together.')
  try {
    const files = await Promise.all(chosen.map(async f => ({ name: f.name, type: f.type || 'application/octet-stream', bytes: new Uint8Array(await f.arrayBuffer()) })))
    if (writing !== mine || mine.busy) return
    mine.files.push(...files)
    filesChanged()
  } catch { toast('A file could not be read. Nothing was attached.') }
}

function preview(on) {
  const box = $('#composeForm textarea'), out = $('.preview')
  out.hidden = !on
  box.hidden = on
  put(out, html`<p>${rich(box.value || 'Nothing to preview yet.')}</p>`)
  $('[data-do="format:preview"]').setAttribute('aria-pressed', String(on))
}

const TOKENS = { bold: '**', italic: '*', strike: '~~', underline: '__' }
function format(key) {
  const box = $('#composeForm textarea')
  if (key === 'preview') return preview(!box.hidden)
  if (key === 'sign') return toast('Add a signature in Settings first.')
  if (box.hidden) preview(false)
  const { selectionStart: from, selectionEnd: to } = box, chosen = box.value.slice(from, to), token = TOKENS[key]
  const value = token ? token + (chosen || 'Text') + token : (chosen || 'List item').split('\n').map(line => '• ' + line).join('\n')
  box.setRangeText(value, from, to, 'end')
  if (token) box.setSelectionRange(from + token.length, from + value.length - token.length)
  box.focus()
  writing.changed = true
}

/** Reads the letter that is open. A letter that failed its check has no sender whom one could answer. */
async function answered(use) {
  const mine = visit
  if (!state.letter) return toast('Open a letter first.')
  try {
    const letter = await port.letterOpen({ id: state.letter })
    if (mine !== visit) return
    if (!letter.from) return toast('This letter failed its check. It cannot be answered or forwarded.')
    if (letter.from.name) names.set(letter.from.address.toLowerCase(), letter.from.name)
    await use(letter, mine)
  } catch (error) { if (!refused(error)) toast('This letter could not be opened just now.') }
}
onAction('reply', () => answered(letter => write(replyTo(letter))))
onAction('forward', () => answered(async (letter, mine) => {
  const files = letter.attachments ?? [], checked = letter.check === 'checked'
  const read = checked ? await Promise.all(files.map(async f => ({ name: f.name, type: f.type || 'application/octet-stream', bytes: await port.attachmentGet({ id: letter.id, attachmentId: f.id }) }))) : []
  if (mine !== visit) return
  write(forwardOf(letter, read))
  if (files.length && !checked) toast('Its files are not attached: the letter has not passed its check.')
}))

// Sending.

/** What went wrong, if anything did. `true`: it is said, and there is nothing more to do. */
function wrong(result) {
  if (result.error && refused(result.error)) return true
  if (result.trouble) toast(result.trouble)
  else if (result.refused) toast(refusal(result.refused), null, 8000)
  else return false
  return true
}

onSubmit('composeForm', async ({ when, soon }, form) => {
  if (writing.busy) return
  const later = !form.querySelector('.schedule').hidden, at = soon ? seconds() + 15 : Math.floor(Date.parse(when) / 1000)
  if (later && !(at > seconds())) return toast('Choose a future date and time')
  if (later && at > seconds() + limits().holdSeconds) return toast('Choose a time within the next 7 days.')
  const mine = visit, button = form.querySelector('[type=submit]')
  writing.busy = true
  $('.dialoghead button').focus()
  form.inert = true
  put(button, html`Sending…`)
  const result = await outbox.send(letterOf(read(), names), { holdUntil: later ? at : seconds() + UNDO_SECONDS, planned: later })
  if (mine !== visit) return
  writing.busy = false
  form.inert = false
  put(button, html`${later ? SCHEDULE : SEND}`)
  if (wrong(result)) {
    if (writing) writing.changed = true
    return rescue()
  }
  if (writing.id) outbox.drop(writing.id)
  writing = null
  if (form.isConnected) close()
  onItsWay(result.row)
})

/** Shows a letter that was handed over. The flight says what is known, and its end changes nothing. */
function onItsWay({ id }) {
  const row = outbox.row(id)
  goTo(planned(row) ? 'Scheduled' : 'Sent', id)
  if (dialogOpen() === 'gate') return
  if (planned(row)) return toast('Scheduled · ' + timings(row.holdUntil))
  if (row.state === 'notKnown') return toast(words(row).long, null, 8000)
  told = { id }
  const undo = () => undoSend(id), { to, cc, bcc, subject, text } = row.letter
  fly({ name: firstName([...to, ...cc, ...bcc][0]), subject: subject || 'A little note', text, note: words(row).short, dark: state.dark, still: !state.flights }, () => {
    const known = outbox.row(id)
    if (!known) return
    toast(words(known).short, canUndo(known) ? undo : null, 10000)
    told = { id, notice: $('#notice div') }
  }, canUndo(row) ? undo : undefined)
}

/** What a flight or a notice says of a letter stays true when its state changes under it. */
function correct() {
  const row = outbox.row(told?.id)
  if (!row) return
  if (dialogOpen() === 'flight') {
    put($('.flightFoot small'), html`${words(row).short}`)
    if (!canUndo(row)) $('[data-do=undoFlight]')?.remove()
  } else if (told.notice?.isConnected && !canUndo(row)) {
    told = null
    toast(words(row).short)
  }
}

/** Stops a letter. It comes back as a draft, open in the editor after "Undo". */
async function undoSend(id, edit = true) {
  const mine = visit, result = await outbox.undo(id)
  if (mine !== visit || wrong(result)) return
  if (result.draft) {
    goTo('Drafts', result.draft.id)
    if (edit) write({ ...result.draft, heading: 'Edit your letter' })
    else toast('Moved to Drafts')
    return
  }
  redraw()
  toast(result.late ? 'Too late to undo.' : result.lost ? 'It is not known whether your letter was stopped. Its state will show it.' : 'Canceled')
}
onAction('undoSend', id => undoSend(id, !planned(outbox.row(id))))
onAction('sendNow', async id => {
  const mine = visit, result = await outbox.sendNow(id)
  if (mine !== visit) return
  if (result.row) return onItsWay(result.row)
  if (result.draft) goTo('Drafts', result.draft.id)
  if (wrong(result)) return
  redraw()
  toast(result.late ? 'It is being sent already.' : 'It is not known whether your letter was stopped. Its state will show it.')
})

onAction('sendAgain', id => {
  const row = outbox.row(id)
  show('Send again?', html`${callout('It may arrive twice', `${words(row).long} If you send it again, the same people may get it twice.`, 'tsuru')}<div class="foot">${btn('close', 'Cancel', 'secondary')}${btn('sendAgainNow:' + id, [ic('send', 17), 'Send again'], 'primary')}</div>`, 'compact')
})
onAction('sendAgainNow', async id => {
  const mine = visit, result = await outbox.sendAgain(id, { holdUntil: seconds() + UNDO_SECONDS })
  if (mine !== visit || wrong(result)) return
  if (result.row) return onItsWay(result.row)
  redraw()
  toast(result.changed ? 'Its state has changed. It was not sent again.' : 'The server does not answer. It was not sent again.')
})

// The states. No signal comes when one changes, so they are asked for at the start and while a screen about sending is open.

export async function askStates() {
  const mine = visit, asked = outbox, { back, error } = await outbox.refresh()
  if (mine !== visit || asked !== outbox || error && refused(error)) return
  if (back.length) toast(`${refusal(back[0].refused)} Your letter is in Drafts.`, null, 8000)
  correct()
  if (drawn !== outbox.version && !dialogOpen()) redraw()
}
onAction('askStates', askStates)

/** `beforeunload`: these are in memory only. */
const unsaved = () => writing?.changed || writing?.busy || outbox.atRisk()

onStart(given => {
  open(given, firstDrafts)
  askStates()
  setInterval(() => {
    const looking = state.view === 'mail' && FOLDERS.includes(state.folder) && !document.hidden
    if (state.me.address && (looking || outbox.waits())) askStates()
  }, 5000)
  document.addEventListener('input', e => { if (writing && e.target.form?.id === 'composeForm') writing.changed = true })
  document.addEventListener('change', e => { if (e.target.id === 'upload') attach(e.target) })
  // The preview hides the field, and a hidden field cannot show what is missing.
  document.addEventListener('invalid', e => { if (e.target.name === 'body' && e.target.hidden) preview(false) }, true)
  new MutationObserver(rescue).observe($('#panel'), { childList: true })
  window.addEventListener('beforeunload', e => { if (unsaved()) e.preventDefault() })
})

// The page forgets everything. The app's drafts and letters stay for the member who signs in again, with what stood in the editor.
onForget(() => {
  if (!port) return
  if (!('login' in port)) return open(port)
  if (writing?.changed) save()
  writing = null
})
