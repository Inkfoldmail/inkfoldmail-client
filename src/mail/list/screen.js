// The lists of letters, what can be done to letters, and new labels, as the prototype draws them (`client.js`).
import { html } from '../../ui/html.js'
import { avatar, btn, field, ic, illustration, option, scene, submit, tool, visible } from '../../ui/parts.js'
import { close, show, toast } from '../../ui/dialog.js'
import { createButton, find, isMobile, labels, refresh } from '../../app/frame.js'
import { loadNavigation } from '../../app/main.js'
import { onAction, onPane, onStart, onSubmit } from '../../app/registry.js'
import { change, onForget, state, visit } from '../../app/state.js'
import { boxOf, createStore, isIn } from './store.js'
import { stamp } from './stamp.js'

const $ = s => document.querySelector(s)

/** The letters of this session. The reader (C06) draws and changes the open letter through it, too. */
export let store = null
/** The letters that are chosen together, or `null` when none are being chosen. */
let chosen = null
/** Which list was drawn last. */
let drawn = ''

onStart(port => {
  const open = () => createStore(port, {
    changed() { if (state.view === 'mail') refresh() },
    navigate: () => navigate(port),
  })
  store?.end()
  store = open()
  onForget(() => {
    store.end()
    store = open()
    chosen = null
  })
})

/** Asks for the folders, labels and numbers again. */
async function navigate(port) {
  const mine = visit
  await loadNavigation(port)
  const spam = boxOf('Spam')
  const { total } = spam ? await port.encryptedEmailQuery({ filter: { inMailbox: spam.id }, limit: 0, calculateTotal: true }) : { total: 0 }
  if (mine !== visit) return
  change({ counts: { ...state.counts, Spam: total } })
  // Another device took away the label that is on the screen.
  if (state.view === 'mail' && /^m[0-9A-V]+$/.test(state.folder) && !boxOf(state.folder)) change({ folder: 'Inbox', letter: null, detail: false })
}

// --- Drawing

const isStarred = letter => letter.keywords.$flagged === true
const isUnread = letter => !letter.keywords.$seen
const plain = text => text.replace(/(\*\*|__|~~|\*)/g, '')

function row(letter) {
  const { id, check, from, to, subject, snippet, attachmentNames } = letter
  const failed = check === 'failed', out = isIn(letter, 'Sent'), unread = isUnread(letter), star = isStarred(letter)
  const people = failed ? [] : out ? to ?? [] : [from].filter(Boolean)
  const name = visible(people.map(p => p.name || p.address).join(', ')) || (failed ? 'Unknown sender' : out ? 'No recipient' : 'Unknown sender')
  const picked = chosen?.has(id), marked = chosen ? picked : !isMobile() && state.letter === id
  const pressed = chosen ? html`aria-pressed="${String(picked)}"` : marked && html`aria-current="true"`
  return html`<div class="row ${marked && 'sel'} ${unread && 'unread'}">
 <button type="button" data-do="${(chosen ? 'toggle:' : 'read:') + id}" class="openMail" ${pressed} ${unread && html`aria-description="Unread"`}>${chosen ? html`<i class="selector">${ic(picked ? 'square-check' : 'square')}</i>` : avatar({ address: people[0]?.address, name }, 39)}<span class="summary"><span class="from"><strong>${out && 'To: '}${name}</strong><time>${stamp(letter)}</time></span><span class="subject">${attachmentNames?.length > 0 && ic('paperclip', 14)}${failed ? 'This letter failed its check' : visible(subject) || '(No subject)'}</span><span class="snippet">${failed ? 'It is kept, and cannot be shown.' : visible(plain(snippet ?? ''))}</span></span></button>${tool('star:' + id, 'star', star ? 'Remove star' : 'Star message', star ? 'gold' : '')}</div>`
}

/** What stands in a list without letters. */
function emptyPlace() {
  const { folder, query, only, friend, dark } = state
  const keepsakes = labels().find(l => l.id === folder)?.name === 'Keepsakes'
  const write = ['compose', 'Write a letter'], browse = ['folder:Inbox', 'Browse inbox']
  const [title, text, who, button = []] =
    only === 'starred' ? ['No starred mail', 'Star a message to see it here.', 'luna', ['filter:all', 'Show all']]
      : query ? ['No letters found', 'Try a name or a different word.', 'maple', ['clear', 'Clear search']]
        : only === 'unread' ? ['All caught up', 'You’ve read every letter here.', 'luna', ['filter:all', 'Show all mail']]
          : keepsakes ? ['A place for keepsakes', 'Open a letter, tap the three dots and choose Keepsakes.', 'mochi', browse]
            : {
                Scheduled: ['Nothing scheduled', 'Choose Send later when you write a letter.', 'tsuru', write],
                Snoozed: ['No sleeping letters', 'Choose Snooze from a letter’s menu to bring it back later.', 'luna'],
                Spam: ['No unwanted mail', 'Letters from blocked senders will land here.', 'kura'],
                Drafts: ['A fresh page', 'Starting a letter? Your drafts will be here.', 'sumi', write],
                Starred: ['No stars yet', 'Star a letter to keep it close.', 'luna', browse],
                Trash: ['All tidied up', 'There’s nothing in the trash.', 'kura'],
                Archive: ['Room to spare', 'Archived letters will rest here.', 'kura'],
                Sent: ['Ready for takeoff', 'Your sent letters will land here.', 'tsuru', write],
                Inbox: ['A quiet inbox', 'A little time to write to someone you miss.', friend, write],
              }[folder] ?? ['No letters here yet', 'A little time to write to someone you miss.', friend, write]
  const card = isMobile() && keepsakes && !query && !only && scene(dark ? 'night' : 'spring', 'Ori sailing on a paper boat')
  return illustration(title, text, who, button[0], button[1], card || '')
}

const troubleTitle = () => store.trouble === 'notKnown' ? 'No connection' : 'Your letters could not be loaded'

function batchBar(rows) {
  const all = rows.length > 0 && rows.every(l => chosen.has(l.id))
  return html`<div class="batch">${tool('all', all ? 'square-check' : 'square', all ? 'Deselect all' : 'Select all')}<strong>${chosen.size} selected</strong>${tool('batch:read', 'mail-open', 'Mark read')}${tool('batch:Archive', 'archive', 'Archive selected')}${tool('batch:Trash', 'trash-2', 'Trash selected')}${tool('endBatch', 'x', 'Exit selection')}</div>`
}
const filters = [['all', 'All'], ['unread', 'Unread'], ['starred', 'Starred']]
const quickFilters = () => html`<div class="quickfilters" role="group" aria-label="Show messages">${filters.map(([key, name]) => btn('filter:' + key, name, (state.only || 'all') === key ? 'active' : ''))}${tool('beginBatch', 'square-check', 'Select messages')}</div>`

/**
 * The list pane. It also says which letters it shows (`state.list`) and, beside a reader, opens the first one when none is open.
 * @param {import('../../ui/html.js').Markup} [above] rows of another card that stand above the letters, such as those that wait to be sent
 */
function draw(above) {
  const { folder, query, only } = state, mobile = isMobile(), list = [folder, query, only].join('|')
  if (list !== drawn) chosen = null
  drawn = list
  store?.ensure()
  // On a narrow window the list is only seen after the letter is closed, so a letter that was read leaves the unread ones.
  const before = state.list, rows = store?.rows(mobile ? null : state.letter) ?? [], loaded = store?.loaded
  if (chosen) chosen = new Set(rows.map(l => l.id).filter(id => chosen.has(id)))
  change({ list: Object.freeze(rows.map(l => l.id)) })
  // One that was opened from elsewhere, such as from a conversation, was never in the list and stays.
  const gone = !state.letter || (before.includes(state.letter) && !state.list.includes(state.letter))
  if (!mobile && !above && loaded && gone) change({ letter: state.list[0] ?? null })
  queueMicrotask(fill)

  const inbox = folder === 'Inbox' && !query, unread = state.counts.Inbox ?? 0
  const title = query ? 'Search results' : labels().find(l => l.id === folder)?.name ?? folder
  const trouble = store?.trouble
  const again = trouble && html`<div class="queueNote" role="status">${ic('wifi', 18)}<span>${troubleTitle()}</span>${btn('check', 'Try again', 'textlink')}</div>`
  const nothing = !above && rows.length === 0 && (loaded ? emptyPlace() : trouble && illustration(troubleTitle(), store.trouble === 'notKnown' ? 'Your letters come as soon as your server answers.' : 'Please try again in a moment.', 'kura', 'check', 'Try again'))
  return html`<section class="inbox pane"><div class="listhead mailhead"><h1 title="${title}"><button class="accountTitle" data-do="accounts" aria-label="Switch inbox"><span>${title}</span>${ic('chevron-down', 16)}</button></h1>${inbox && html`<span class="count" aria-label="${unread} unread">${unread}</span>`}<div class="actions">${tool('check', 'refresh-cw', 'Check mail')}${tool('filters', 'list-filter', 'Inbox tools')}${mobile && createButton('mobileCreate primary')}</div></div>${mobile && find()}${chosen ? batchBar(rows) : quickFilters()}<div class="scroll mails" aria-busy="${String(!loaded && !trouble)}">${above}${(rows.length > 0 || above || loaded) && again}${rows.map(row)}${nothing}</div></section>`
}
onPane('mail.list', draw)

/** Loads more when the end of the list is near. */
function fill() {
  const el = $('.mails')
  if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 600) store?.more()
}
globalThis.document?.addEventListener('scroll', e => { if (e.target.matches?.('.mails')) fill() }, true)

// --- Doing something to letters

/**
 * Says how a change ended, once that is known. `text` is what it says when all of it was done; without it only a failure is said.
 * @param {number} count how many letters it was for
 */
async function tell(answer, count, text, restored = () => {}) {
  const mine = store, { done, problem, undo } = await answer
  if (mine !== store || problem === 'ended') return
  if (!done.length) {
    if (problem === 'notKnown') toast('No answer from your server. The change may not be saved')
    else if (problem) toast('Your server refused the change')
    return
  }
  if (done.length === count && !text) return
  toast(done.length === count ? text : `${done.length} of ${count} letters updated`, undo.size > 0 && (() => {
    tell(store.update(undo), undo.size)
    restored()
    refresh()
  }))
}

/** Leaves the open letter when the change took it out of the list. */
function leave(keep = state.letter) {
  if (!store.rows(keep).some(l => l.id === state.letter)) change({ letter: null, detail: false })
}

onAction('star', id => {
  const letter = store.find(id)
  if (!letter) return
  tell(store.mark([id], '$flagged', !isStarred(letter)), 1)
  if (id === state.letter) leave()
})
onAction('unread', () => {
  const letter = store.find(state.letter)
  if (!letter) return
  tell(store.mark([letter.id], '$seen', isUnread(letter)), 1, isUnread(letter) ? 'Marked as read' : 'Marked unread')
  leave(null)
})
onAction('move', folder => {
  const id = state.letter
  if (!store.find(id)) return
  tell(store.move([id], folder), 1, 'Moved to ' + folder, () => change({ letter: id }))
  change({ letter: null, detail: false })
})
onAction('assign', label => {
  const id = state.letter
  if (!store.find(id)) return
  tell(store.label(id, label), 1, 'Labeled ' + labels().find(l => l.id === label)?.name)
  leave()
})
onAction('more', () => {
  const letter = store.find(state.letter)
  if (!letter) return
  const spam = isIn(letter, 'Spam')
  show('Message actions', html`${!isIn(letter, 'Sent') && [option('snooze', 'alarm-clock', 'Snooze'), option('move:' + (spam ? 'Inbox' : 'Spam'), 'shield-alert', spam ? 'Not spam' : 'Move to spam'), option('block', 'ban', 'Block sender')]}${option('forward', 'forward', 'Forward')}${option('contact', 'book-user', 'View contact')}<small>Label</small>${labels().map(l => option('assign:' + l.id, 'tag', l.name, letter.mailboxIds[l.id]))}`, 'compact')
})

// --- Many at once

onAction('beginBatch', () => {
  chosen = new Set()
  change({ detail: false })
})
onAction('endBatch', () => { chosen = null })
onAction('toggle', id => { if (!chosen?.delete(id)) chosen?.add(id) })
onAction('all', () => { chosen = state.list.every(id => chosen?.has(id)) ? new Set() : new Set(state.list) })
onAction('batch', what => {
  const ids = [...chosen ?? []]
  if (!ids.length) return toast('Choose at least one letter')
  chosen = null
  tell(what === 'read' ? store.mark(ids, '$seen', true) : store.move(ids, what), ids.length, `${ids.length} ${ids.length === 1 ? 'letter' : 'letters'} updated`)
  change({ letter: null })
})

// --- The list itself

onAction('filter', only => {
  if ($('.mails')) $('.mails').scrollTop = 0
  change({ only: only === 'all' ? '' : only, letter: null })
})
onAction('filters', () => show('Inbox tools', html`${option('oriFind', 'sparkles', 'Find with Ori')}${option('rules', 'list-filter', 'Mail rules')}${option('alerts', 'mail-check', 'Notifications')}${option('check', 'refresh-cw', 'Check mail')}${option('findTools', 'search', 'Advanced search')}${option('beginBatch', 'square-check', 'Select messages')}${option('filter:all', 'mail', 'All messages', !state.only)}${option('filter:unread', 'mail-open', 'Unread only', state.only === 'unread')}${option('filter:starred', 'star', 'Starred only', state.only === 'starred')}`, 'compact'))
onAction('check', () => {
  const mine = store
  store.check().then(() => { if (mine === store && !store.trouble) toast('Your mail is up to date') })
})

onAction('addLabel', () => show('Create label', html`<form id="labelForm">${field('Name', 'name', '', 'text', html`required maxlength="25"`)}<div class="foot">${submit('Create label')}</div></form>`))
onSubmit('labelForm', async ({ name }, form) => {
  const button = form.querySelector('[type=submit]')
  if (!name.trim() || button.disabled) return
  button.disabled = true
  const mine = store, problem = await store.createLabel(name.trim())
  if (mine !== store || problem === 'ended') return
  button.disabled = false
  if (problem === null) {
    if (form.isConnected) close()
    return toast('Label created')
  }
  toast(problem === 'overQuota' ? 'There is no room for another label' : problem === 'notKnown' ? 'No answer from your server. Look for the label before you try again' : 'Your server refused the label')
})
