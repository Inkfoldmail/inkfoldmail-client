// Starts the frame: its own buttons, the keyboard, and the member's name and folders from the port.
import { html } from '../ui/html.js'
import { friends, option, portraits } from '../ui/parts.js'
import { shiftMonth, today } from '../ui/dates.js'
import { close, dialogOpen, dismiss, gateDark, holdTab, land, runUndo, show, toast } from '../ui/dialog.js'
import { createAction, isCompact, isMobile, keepWidth, modules, platformIcon, platforms, refresh, render, renderSearch, sidebar, sizeList, switcher, themeButton } from './frame.js'
import { actionFor, formFor, onAction, refused, startAll } from './registry.js'
import { change, state, visit } from './state.js'

const $ = s => document.querySelector(s)

const openDrawer = () => show('Navigation', html`<div class="actions">${switcher()}${themeButton()}</div>${sidebar()}`, 'drawer')

/** Goes to Mail, Calendar or Contacts. */
export const go = view => change({ view, query: '', only: '', letter: null, detail: false, folder: view === 'contacts' ? 'all' : 'Inbox' })

onAction('close', () => dismiss(), { keep: true })
onAction('undo', () => runUndo(), { keep: true })
onAction('view', go)
onAction('folder', folder => change({ folder, query: '', only: '', letter: null, detail: false }))
onAction('group', folder => change({ folder, detail: false }))
onAction('folders', () => {
  change({ foldersOpen: !state.foldersOpen })
  if (isCompact() || isMobile()) openDrawer()
})
onAction('drawer', openDrawer)
onAction('back', () => change({ detail: false }))
onAction('clear', () => change({ query: '', letter: null }))
onAction('day', day => change({ day, query: '' }))
onAction('month', n => change({ day: shiftMonth(state.day, +n), query: '' }))
onAction('platforms', () => show('Switch platform', html`${Object.entries(platforms).map(([key, name]) => option('os:' + key, platformIcon(key), name, key === state.platform))}`, 'compact'))
onAction('os', platform => change({ platform }))
onAction('theme', () => change({ dark: !state.dark }))
onAction('gateTheme', () => {
  change({ dark: !state.dark })
  document.body.classList.toggle('dark', state.dark)
  gateDark(state.dark)
}, { keep: true })

/** Runs `name` or `name:value`, as a button's `data-do` has it. */
export async function action(command) {
  const at = command.indexOf(':'), name = at < 0 ? command : command.slice(0, at)
  if (dialogOpen() === 'flight') return land(name === 'undoFlight')
  const entry = actionFor(name)
  if (!entry) return toast('Not built yet')
  const focused = document.activeElement?.dataset?.do
  if (!entry.keep) close()
  const opener = document.activeElement?.dataset?.do
  await entry.run(...(at < 0 ? [] : [command.slice(at + 1)]))
  if (dialogOpen()) return
  render()
  // Drawing again made new buttons: the one that the member used, or the one that opened its dialog, has the focus again.
  if (document.activeElement === document.body) {
    const buttons = [...document.querySelectorAll('#app button,#chooser button')]
    const button = name => name && buttons.find(el => el.dataset.do === name)
    // A letter that opened or left takes its button with it: then the way back, the letter that is open now, or the list.
    const same = button(focused) || button(opener) || (focused && (button('back') || button('read:' + state.letter) || document.querySelector('.mails button')))
    if (same) same.focus({ preventScroll: true })
  }
}

function listen() {
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-do]')
    if (el) action(el.dataset.do)
    else if (e.target.classList.contains('shade')) dismiss()
  })
  document.addEventListener('submit', e => {
    e.preventDefault()
    formFor(e.target.id)?.(Object.fromEntries(new FormData(e.target)), e.target)
  })
  document.addEventListener('input', e => {
    if (e.target.id !== 'search') return
    change({ query: e.target.value.trim() && e.target.value, letter: null }) // only white space is no search
    renderSearch()
  })
  document.addEventListener('keydown', e => {
    if (e.target.matches('.grip')) {
      const width = $('.inbox').offsetWidth
      const to = { ArrowLeft: width - 16, ArrowRight: width + 16, Home: 304, End: 510, Enter: 0 }
      if (Object.hasOwn(to, e.key)) { e.preventDefault(); sizeList(to[e.key], true) }
    }
    if (e.key === 'Escape') {
      if (dialogOpen()) dismiss()
      else if (state.query) action('clear')
      else if (isMobile() && state.detail) action('back')
    }
    if (dialogOpen() && e.key === 'Tab') holdTab(e)
    if (dialogOpen() || e.metaKey || e.ctrlKey || e.altKey || e.target.matches('input,textarea,select')) return
    if (e.key === '/') { e.preventDefault(); $('#search')?.focus() }
    if (e.key.toLowerCase() === 'c') { e.preventDefault(); action(createAction()[0]) }
  })

  let dragging = null
  document.addEventListener('pointerdown', e => {
    if (!e.target.matches('.grip') || e.button !== 0) return
    dragging = e.pointerId
    e.target.setPointerCapture(e.pointerId)
  })
  document.addEventListener('pointermove', e => {
    if (e.pointerId === dragging && e.target.matches('.grip')) sizeList(e.clientX - $('.panes').getBoundingClientRect().left)
  })
  document.addEventListener('lostpointercapture', e => {
    if (e.pointerId !== dragging) return
    dragging = null
    if ($('.grip')) sizeList($('.inbox').offsetWidth, true)
  })
  document.addEventListener('dblclick', e => { if (e.target.matches('.grip')) sizeList(0, true) })

  window.addEventListener('resize', () => {
    const { classList } = document.body
    if (classList.contains('mobile') !== isMobile() || classList.contains('compactLayout') !== isCompact()) render()
    else sizeList()
  })
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', render)
}

/** Asks for the member and the folders, and draws them. A card calls it after it changed a label or read a letter. */
export async function loadNavigation(port) {
  const mine = visit
  const [me, { list }] = await Promise.all([port.sessionGet(), port.mailboxGet({ ids: null })])
  const inbox = list.find(box => box.role === 'inbox')
  const unread = inbox && await port.encryptedEmailQuery({ filter: { inMailbox: inbox.id, notKeyword: '$seen' }, limit: 0, calculateTotal: true })
  if (mine !== visit) return
  change({
    me, mailboxes: list.sort((a, b) => a.sort - b.sort || (a.id < b.id ? -1 : 1)),
    counts: { ...state.counts, Inbox: unread?.total ?? 0 },
  })
  refresh()
}

/**
 * @param {object} options
 * @param {import('../port/port.js').Port} options.port
 * @param {Pick<Storage, 'getItem' | 'setItem'>} [options.keep] where the width of the list and the paper friend outlive a visit. The
 *   app has a place for them; the page has none (SCR-066)
 * @param {Record<string, string>} [options.pictures] portraits of the sample people, by address
 */
export async function start({ port, keep, pictures = {} }) {
  for (const [address, file] of Object.entries(pictures)) portraits.set(address, file)
  const read = name => { try { return keep?.getItem(name) } catch { return null } }
  keepWidth(Number(read('inkfold.list-width')) || 0, width => { try { keep?.setItem('inkfold.list-width', String(width)) } catch { /* it lasts for this visit */ } })
  const params = new URLSearchParams(location.search), friend = read('inkfold.companion')
  if (Object.hasOwn(modules, params.get('view'))) go(params.get('view'))
  if (Object.hasOwn(platforms, params.get('platform'))) change({ platform: params.get('platform') })
  if (friend && Object.hasOwn(friends, friend)) change({ friend })
  change({ day: today(), dark: params.get('theme') === 'dark' })
  listen()
  startAll(port)
  render()
  try { await loadNavigation(port) } catch (e) { if (!refused(e, true)) toast('Your folders could not be loaded') }
}
