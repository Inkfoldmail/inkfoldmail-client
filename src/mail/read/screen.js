// Opens a letter: the row first, then the letter itself, which is checked and opened below the port.
import { address, html, swap } from '../../ui/html.js'
import { show, toast } from '../../ui/dialog.js'
import { isMobile, quietReader } from '../../app/frame.js'
import { onAction, onPane, onStart, refused } from '../../app/registry.js'
import { change, onForget, state } from '../../app/state.js'
import { LIMITS } from '../../port/port.js'
import { store } from '../list/screen.js'
import { drawLetter, drawMissing, drawSecurity, fileName, picturesOf, toSave } from './letter.js'

let port
/**
 * The open letter: its row or the opened letter, how far it is, the addresses of its pictures, and whether the member opened it (`read`)
 * or the list did, which does not mark it as read. Its folders and marks are those of the store of the lists.
 */
let open = null
/** The addresses of files that this screen made: a file stays in the memory until its address is given back. */
const made = new Set()

function addressOf(file) {
  const url = URL.createObjectURL(file)
  made.add(url)
  return url
}

function giveBack(...urls) {
  for (const url of urls) { URL.revokeObjectURL(url); made.delete(url) }
}

const LATER = 'Check your connection and try again. Nothing was changed.'

function draw() {
  if (!state.letter) return quietReader()
  if (open?.id !== state.letter) start(state.letter) // the list opens letters, too
  keepPlace()
  const common = { ...open, narrow: isMobile(), mobile: isMobile() }, now = store.find(open.id)
  if (!open.letter) return drawMissing({ ...common, friend: state.friend })
  const letter = now ? { ...open.letter, keywords: now.keywords, mailboxIds: now.mailboxIds } : open.letter
  return drawLetter({ ...common, letter, list: state.list, mailboxes: state.mailboxes, me: state.me })
}

/** News draw the window at any moment. The letter stays where the member was reading, with what was unfolded. */
function keepPlace() {
  const mine = open, parts = () => [...document.querySelectorAll('.reader details')], top = document.querySelector('.reader .scroll')?.scrollTop
  if (mine.drawn && top !== undefined) {
    const unfolded = parts().map(el => el.open)
    queueMicrotask(() => {
      if (open !== mine || !document.querySelector('.reader .scroll')) return
      parts().forEach((el, i) => { el.open = unfolded[i] ?? false })
      document.querySelector('.reader .scroll').scrollTop = top
    })
  }
  mine.drawn = true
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

function start(id) {
  giveBack(...(open?.pictures ?? []).map(p => String(p.url)))
  open = { id, letter: null, opened: false, trouble: '', pictures: [], related: [], read: false, drawn: false }
  load(open)
}

function read(id) {
  change({ letter: id, detail: true })
  if (open?.id !== id || open.trouble) start(id)
  open.read = true
  markSeen()
}

async function load(mine) {
  const { id } = mine, still = () => open === mine
  try {
    const row = await store.open(id)
    if (!still()) return
    if (!row) throw new Error('gone')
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
  markSeen()
  await Promise.all([loadPictures(mine), loadThread(mine)].map(work => work.catch(e => refused(e)))) // the letter is there without them
  if (still()) redraw()
}

/** Through the store, so that the list and the numbers follow. A letter that did not open stays unread. */
function markSeen() {
  if (open.read && open.opened && !(store.find(open.id) ?? open.letter).keywords.$seen) store.mark([open.id], '$seen', true)
}

async function loadPictures(mine) {
  for (const { id, name, type } of picturesOf(mine.letter)) {
    const bytes = await port.attachmentGet({ id: mine.id, attachmentId: id })
    if (open !== mine) return
    mine.pictures.push({ id, name, url: address(addressOf(new Blob([bytes], { type }))) })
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

/** Saves a file. It is never opened: in a tab of its own it would have the rights of this page. */
async function download(attachmentId) {
  const { id, letter } = open, { name } = letter.attachments.find(a => a.id === attachmentId)
  const mine = open
  let bytes
  try { bytes = await port.attachmentGet({ id, attachmentId }) } catch (e) { return refused(e) || toast('The file could not be saved') }
  if (open !== mine) return
  const a = document.createElement('a'), saved = toSave(name, bytes), url = addressOf(saved.file)
  a.download = saved.name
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
