// Opens a letter: the row first, then the letter itself, which is checked and opened below the port.
import { address, html, swap } from '../../ui/html.js'
import { show, toast } from '../../ui/dialog.js'
import { isMobile, quietReader } from '../../app/frame.js'
import { onAction, onPane, onStart, refused } from '../../app/registry.js'
import { change, onForget, state } from '../../app/state.js'
import { LIMITS } from '../../port/port.js'
import { drawLetter, drawMissing, drawSecurity, fileName, picturesOf } from './letter.js'

let port
/** The open letter: its row or the opened letter, how far it is, and the addresses of its pictures. */
let open = null
/** The addresses of files that this screen made: a file stays in the memory until its address is given back. */
const made = new Set()

function addressOf(bytes, type) {
  const url = URL.createObjectURL(new Blob([bytes], { type }))
  made.add(url)
  return url
}

function giveBack(...urls) {
  for (const url of urls) { URL.revokeObjectURL(url); made.delete(url) }
}

const LATER = 'Check your connection and try again. Nothing was changed.'

function draw() {
  if (!state.letter || open?.id !== state.letter) return quietReader()
  const common = { ...open, narrow: isMobile(), mobile: isMobile() }
  return open.letter ? drawLetter({ ...common, list: state.list ?? [], mailboxes: state.mailboxes, me: state.me }) : drawMissing({ ...common, friend: state.friend })
}

/** Draws only this pane again, and the focus keeps its place in it. */
function redraw() {
  const pane = document.querySelector('.reader')
  if (!pane) return
  const had = pane.contains(document.activeElement) && document.activeElement.dataset.do
  // On a narrow window the list with the member's button is gone.
  const lost = isMobile() && document.activeElement === document.body && 'back'
  swap(pane, draw())
  if (had || lost) [...document.querySelectorAll('.reader button')].find(el => el.dataset.do === (had || lost))?.focus({ preventScroll: true })
}

function read(id) {
  giveBack(...(open?.pictures ?? []).map(p => String(p.url)))
  open = { id, letter: null, opened: false, trouble: '', pictures: [], related: [] }
  change({ letter: id, detail: true })
  load(open)
}

async function load(mine) {
  const { id } = mine, still = () => open === mine
  try {
    const row = (await port.encryptedEmailGet({ ids: [id] })).list[0]
    if (!row) throw new Error('gone')
    if (!still()) return
    mine.letter = row
    redraw()
    const letter = await port.letterOpen({ id })
    if (!still()) return
    Object.assign(mine, { letter, opened: true })
  } catch (e) {
    if (!still() || refused(e)) return
    mine.trouble = e.message === 'gone' || e.type === 'notFound' ? 'It is not in your mailbox any more.' : LATER
    return redraw()
  }
  redraw()
  await Promise.all([markSeen(mine), loadPictures(mine), loadThread(mine)].map(work => work.catch(e => refused(e)))) // the letter is there without them
  if (still()) redraw()
}

async function markSeen(mine) {
  if (mine.letter.keywords.$seen) return
  const { updated } = await port.encryptedEmailSet({ update: { [mine.id]: { 'keywords/$seen': true } } })
  if (!Object.hasOwn(updated, mine.id) || open !== mine) return
  mine.letter = { ...mine.letter, keywords: { ...mine.letter.keywords, $seen: true } }
  // `main.js` starts the client after the cards are loaded, so it is asked for when it is needed.
  const { loadNavigation } = await import('../../app/main.js'), focused = document.activeElement?.dataset.do
  await loadNavigation(port)
  // It drew the whole window again, so the button with the focus is a new one.
  if (focused && document.activeElement === document.body) [...document.querySelectorAll('#app button')].find(el => el.dataset.do === focused)?.focus({ preventScroll: true })
}

async function loadPictures(mine) {
  for (const { id, name, type } of picturesOf(mine.letter)) {
    const bytes = await port.attachmentGet({ id: mine.id, attachmentId: id })
    if (open !== mine) return
    mine.pictures.push({ id, name, url: address(addressOf(bytes, type)) })
  }
}

async function loadThread(mine) {
  const { threadId } = mine.letter
  if (!threadId) return
  const ids = (await port.threadGet({ ids: [threadId] })).list[0]?.emailIds.filter(id => id !== mine.id).slice(-LIMITS.entries) ?? []
  if (!ids.length) return
  const hidden = state.mailboxes.filter(box => ['trash', 'junk'].includes(box.role)), { list } = await port.encryptedEmailGet({ ids })
  mine.related = list.filter(l => !hidden.some(box => l.mailboxIds[box.id])).reverse()
}

/** For a card that changed the open letter (star, folder, label, read): asks for its row again and draws it. */
export async function refresh() {
  const mine = open
  if (!mine?.letter) return
  const row = (await port.encryptedEmailGet({ ids: [mine.id] })).list[0]
  if (!row || open !== mine) return
  mine.letter = { ...mine.letter, keywords: row.keywords, mailboxIds: row.mailboxIds }
  redraw()
}

/** Saves a file. It is never opened: in a tab of its own it would have the rights of this page. */
async function download(attachmentId) {
  const { id, letter } = open, { name } = letter.attachments.find(a => a.id === attachmentId)
  const mine = open
  let bytes
  try { bytes = await port.attachmentGet({ id, attachmentId }) } catch (e) { return refused(e) || toast('The file could not be saved') }
  if (open !== mine) return
  const a = document.createElement('a'), url = addressOf(bytes, 'application/octet-stream')
  a.download = fileName(name)
  a.href = url
  a.click()
  setTimeout(giveBack, 2000, url)
  toast('The file goes to your downloads and stays on this device')
}

onStart(given => { port = given })
onForget(() => { open = null; giveBack(...made) })
onPane('mail.page', draw)
onAction('read', read)
onAction('download', download)
onAction('photo', id => {
  const { name, url } = open.pictures.find(p => p.id === id)
  show(fileName(name), html`<img class="wide" src="${url}" alt="">`, 'lightbox')
})
onAction('mailTrust', () => show('Message security', html`${drawSecurity(open.letter)}`))
