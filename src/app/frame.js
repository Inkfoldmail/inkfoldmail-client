// The window around the screens: header, navigation, panes and the divider, as the prototype draws them (`client.js`).
import { html, put, swap } from '../ui/html.js'
import { avatar, brand, btn, colors, ic, illustration, ori, scene, tool, visible } from '../ui/parts.js'
import { daynum, fmt, monthGrid, today } from '../ui/dates.js'
import { drawPane, pane } from './registry.js'
import { state } from './state.js'

const $ = s => document.querySelector(s)
export const platforms = { web: 'Web', ios: 'iOS', android: 'Android', macos: 'macOS', windows: 'Windows', linux: 'Linux' }
export const modules = { mail: ['Mail', 'mail'], calendar: ['Calendar', 'calendar-days'], contacts: ['Contacts', 'book-user'] }
const boxes = { Inbox: 'inbox', Starred: 'star', Sent: 'send', Drafts: 'file-text', Archive: 'archive', Trash: 'trash-2' }
const extras = { Scheduled: 'clock-arrow-up', Snoozed: 'alarm-clock', Spam: 'shield-alert' }
const createActions = { mail: ['compose', 'square-pen', 'Compose'], calendar: ['newEvent', 'calendar-plus', 'New event'], contacts: ['newContact', 'user-round-plus', 'New contact'] }

const handset = () => ['ios', 'android'].includes(state.platform)
export const isMobile = () => handset() || innerWidth < 800
export const isCompact = () => innerWidth < 1090
export const createAction = () => createActions[state.view]
export const labels = () => state.mailboxes.filter(box => box.role === null).map(box => ({ ...box, name: visible(box.name) }))
export const platformIcon = p => p === 'web' ? 'globe' : ['android', 'ios'].includes(p) ? 'smartphone' : 'monitor'
const monthTitle = () => fmt(state.day, { month: 'long', year: 'numeric' })

export const switcher = () => btn('platforms', [ic(platformIcon(state.platform), 17), platforms[state.platform], ic('chevron-down', 14)], 'switcher', 'Switch platform')
export const themeButton = () => tool('theme', state.dark ? 'sun' : 'moon', state.dark ? 'Day mode' : 'Night mode')
const tabBar = () => Object.entries(modules).map(([id, [name, icon]]) => btn('view:' + id, html`<span>${ic(icon, isMobile() ? 22 : 19)}</span>${name}`, id === state.view ? 'active' : ''))
const findEnd = () => state.query ? tool('clear', 'x', 'Clear search') : html`<kbd>/</kbd>`

/** The search field. In a narrow window it stands in the list pane, so the screen there draws it below its title. */
export const find = () => html`<div class="find">${ic('search', 18)}<input type="text" aria-label="Search ${state.view}" id="search" placeholder="Search ${state.view}" value="${state.query}" autocomplete="off">${findEnd()}${state.view === 'mail' && [tool('oriFind', 'sparkles', 'Find with Ori', 'oriFind'), tool('findTools', 'sliders-horizontal', 'Advanced search', 'advanced')]}</div>`

/** The button that begins a letter, an event or a person. */
export function createButton(cls = 'primary compose') {
  const [action, icon, name] = createAction()
  return btn(action, [ic(icon, 20), html`<span>${name}</span>`, !isMobile() && !isCompact() && html`<kbd>C</kbd>`], cls, name)
}

function header() {
  const profile = btn('profile', avatar(state.me, 34), 'profile', 'Profile and settings')
  if (isMobile()) return html`<header>${tool('drawer', 'menu', 'Open navigation')}${brand()}${profile}</header>`
  return html`<header>${isCompact() ? [tool('drawer', 'menu', 'Open navigation'), createButton('smallCreate primary')] : brand()}<nav aria-label="Workspace">${tabBar()}</nav>${find()}<div class="actions">${switcher()}<i class="separator"></i>${themeButton()}${tool('settings', 'settings', 'Settings')}${profile}</div></header>`
}

const folderRow = (action, content, on, title = '') => btn(action, content, 'folder ' + (on ? 'active' : ''), title)

function folders() {
  const { folder, foldersOpen, counts } = state
  return [Object.entries({ ...boxes, ...(foldersOpen ? extras : {}) }).map(([box, icon]) =>
    folderRow('folder:' + box, [ic(icon), box, counts[box] > 0 && html`<b>${counts[box]}</b>`], folder === box, box)),
  btn('folders', [ic(foldersOpen ? 'chevron-down' : 'chevron-right'), foldersOpen ? 'Less' : 'More'], 'folder', 'Scheduled, Snoozed and Spam')]
}

function miniCalendar() {
  const { day } = state, now = today()
  return html`<div class="minihead"><strong>${monthTitle()}</strong>${tool('month:-1', 'chevron-left', 'Previous month')}${tool('month:1', 'chevron-right', 'Next month')}</div><div class="mini">${'MTWTFSS'.split('').map(s => html`<span>${s}</span>`)}${monthGrid(day).map(d => btn('day:' + d, daynum(d), d === day ? 'picked' : d === now ? 'accent' : d.slice(0, 7) !== day.slice(0, 7) ? 'faded' : '', fmt(d)))}</div>`
}

const directory = () => html`<small>Directory</small>${folderRow('group:all', [ic('users-round'), 'All contacts'], state.folder === 'all')}${folderRow('group:fav', [ic('star'), 'Favorites'], state.folder === 'fav')}`

export function sidebar() {
  const { view, folder } = state
  const groups = labels().map(({ id, name }, i) => btn(view === 'calendar' ? 'calLabel:' + id : 'folder:' + id, html`<i data-style="--color:${colors[i % 5]}"></i><span>${name}</span>`, 'folder label ' + (folder === id ? 'active' : ''), name))
  return html`<aside aria-label="${modules[view][0]} navigation">${createButton()}<div class="rail">${view === 'calendar' ? miniCalendar() : view === 'contacts' ? directory() : folders()}
	 ${view !== 'contacts' && html`<div class="railtitle">${view === 'mail' ? 'Labels' : 'My calendars'}${view === 'mail' && tool('addLabel', 'plus', 'Create label')}</div>${groups}`}</div>
	 <div class="land">${scene(state.dark ? 'flight-night' : 'flight-day', 'Tsuru delivering Ori over the lake')}</div></aside>`
}

/** The pane beside a list when nothing is chosen. `unread` when the list shows only what is not read yet. */
export function quietReader(unread = state.only === 'unread') {
  const { view, query, folder, dark } = state, keepsakes = labels()[3]?.id === folder
  const key = dark ? 'night' : query ? 'summer' : keepsakes ? 'spring' : unread ? 'dusk' : 'autumn'
  const caption = view === 'contacts' ? 'For the people who make your day.' : query ? 'Let’s look a little further.' : keepsakes ? 'For the letters you’ll read again.' : unread ? 'The rest of the day is yours.' : 'A little room to breathe.'
  return html`<section class="reader pane quiet"><div class="postcard">${scene(key, 'Ori on a quiet afternoon')}<p>${caption}</p></div></section>`
}

/** What stands in a pane until its card registers a screen. */
function notBuilt(cls, title) {
  return html`<section class="${cls} pane"><div class="listhead"><h1>${title}</h1></div>${isMobile() && find()}<div class="scroll">${illustration('Not built yet', 'This screen comes with a later card.', state.friend)}</div></section>`
}

function panes() {
  const { view, folder, detail } = state, narrow = isMobile()
  if (view === 'calendar') return pane('calendar.page')?.() ?? notBuilt('calendar', monthTitle())
  const list = () => drawPane(view + '.list', state) ?? notBuilt('inbox', view === 'contacts' ? 'Contacts' : labels().find(l => l.id === folder)?.name ?? folder)
  const page = () => drawPane(view + '.page', state) ?? quietReader()
  if (narrow) return detail ? page() : list()
  return [list(), html`<div class="grip" role="separator" aria-orientation="vertical" aria-label="Resize list" title="Drag to resize. Double-click to reset." aria-valuemin="304" tabindex="0"></div>`, page()]
}

function markActive() {
  const app = $('#app')
  for (const el of app.querySelectorAll('nav button.active,.folder.active')) el.setAttribute('aria-current', 'page')
  for (const el of app.querySelectorAll('.quickfilters button:not(.tool)')) el.setAttribute('aria-pressed', String(el.classList.contains('active')))
}

let context = '', listTop = 0
const scroller = () => $('.mails') || $('.people')

/** Draws the whole window from the state. */
export function render() {
  const { platform, view, folder, query, dark, large, dense, handwriting, detail } = state
  const mobile = isMobile(), desktop = !mobile && platform !== 'web', single = mobile && detail && view !== 'calendar'
  // A list keeps its place as long as it is the same list; the hours of a day always do.
  const before = context, hours = $('.timeline')?.scrollTop
  if (scroller()) listTop = scroller().scrollTop
  context = [view, folder, query].join('|')
  if (before !== context) listTop = 0
  document.body.className = [platform, dark && 'dark', mobile && 'mobile', handset() && 'handset', mobile && 'narrow', large && 'large', dense && 'dense', handwriting && 'handwriting', isCompact() && 'compactLayout', desktop && 'desktop', detail && 'detail'].filter(Boolean).join(' ')
  document.title = `${modules[view][0]} · Inkfoldmail · ${platforms[platform]}`
  put($('#chooser'), html`${handset() && Object.keys(platforms).map(k => btn('os:' + k, [ic(platformIcon(k), 16), platforms[k]], k === platform ? 'active' : ''))}`)
  const status = handset() ? html`<div class="status"><b>9:41</b><i></i>${ic('signal', 16)}${ic('wifi', 16)}${ic('battery-full', 19)}</div>`
    : desktop && html`<div class="titlebar"><div>${platform === 'macos' ? html`<i></i><i></i><i></i>` : [ic('minus', 15), ic('square', 13), ic('x', 16)]}</div>Inkfoldmail · ${modules[view][0]}</div>`
  put($('#app'), html`${status}${!single && header()}<div class="shell page-${view}">${!mobile && !isCompact() && sidebar()}<main><div class="panes">${panes()}</div>${mobile && !single && html`<nav class="bottom" aria-label="Workspace">${tabBar()}${btn('ai', html`<span>${ori()}</span>Ask Ori`)}</nav>`}</main></div>`)
  sizeList()
  markActive()
  if ($('.timeline')) $('.timeline').scrollTop = hours ?? 7.65 * 76
  if (scroller()) scroller().scrollTop = listTop
  // Only when it changes: news draw the window often, and a browser limits how often a page may do this.
  const address = `?platform=${platform}&view=${view}`
  try { if (location.search !== address) history.replaceState(null, '', address) } catch { /* not where the window has no address */ }
}

/** Draws the panes for a changed search and leaves the field in which the member is typing. */
export function renderSearch() {
  const field = $('.find')
  if (field.closest('.panes')) {
    const fresh = document.createElement('div')
    put(fresh, html`${panes()}`)
    const place = fresh.querySelector('.find')
    if (!place) return render()
    const parts = [...place.parentElement.childNodes], at = parts.indexOf(place)
    for (const el of [...field.parentElement.childNodes]) if (el !== field) el.remove()
    field.before(...parts.slice(0, at))
    field.after(...parts.slice(at + 1))
  } else {
    put($('.panes'), html`${panes()}`)
    sizeList()
  }
  markActive()
  const end = field.querySelector('.tool:not(.advanced):not(.oriFind),kbd')
  swap(end, findEnd())
}

/**
 * Draws after news or an answer of the server, which come at any moment: the focus stays on its button, and the search field that
 * the member types in stays the same field.
 */
export function refresh() {
  const focused = document.activeElement
  if (focused?.id === 'search') {
    if ($('.shell > aside')) swap($('.shell > aside'), sidebar())
    return renderSearch()
  }
  render()
  if (document.activeElement !== document.body) return
  const { do: action } = focused?.dataset ?? {}
  const same = action ? [...document.querySelectorAll('#app button,#chooser button')].find(el => el.dataset.do === action) : focused?.matches('.grip') && $('.grip')
  if (same) same.focus({ preventScroll: true })
}

// The divider belongs to the pane, so resizing does not move the global navigation.
let preferred = 0, saveWidth = () => {}
export function keepWidth(width, save) {
  preferred = width
  saveWidth = save
}

export function sizeList(width = preferred, save = false) {
  const list = $('main .inbox'), bar = $('.grip')
  if (!list || !bar || !list.parentElement.clientWidth) return
  const upper = Math.max(304, Math.min(510, list.parentElement.clientWidth - 470))
  const clamped = Math.round(Math.min(upper, Math.max(304, width)))
  list.style.width = width ? clamped + 'px' : ''
  bar.setAttribute('aria-valuemax', upper)
  bar.setAttribute('aria-valuenow', list.offsetWidth)
  if (save) {
    preferred = width ? clamped : 0
    saveWidth(preferred)
  }
}
