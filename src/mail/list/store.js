/**
 * The letters behind the lists: what the server has, what this device changed and has no answer for yet, and the news of other devices.
 * It knows no window: `changed` draws again, `navigate` asks for the folders and labels again (they are in `state`).
 * One store belongs to one session. `end` stops it and drops all letters.
 */
import { LIMITS, PortError } from '../../port/port.js'
import { refused } from '../../app/registry.js'
import { state } from '../../app/state.js'

const ROLES = { Inbox: 'inbox', Sent: 'sent', Drafts: 'drafts', Archive: 'archive', Trash: 'trash', Spam: 'junk' }
// How long until it connects again by itself: without an answer, and after news that ended although the server answers.
const FIRST_WAIT = 2_000, LONGEST_WAIT = 60_000, LONGEST_NEWS_WAIT = 300_000
/** News that were open for so long were good: the waiting begins anew. */
const STEADY = 60_000

/** The mailbox of a folder or a label of the navigation; none for Starred and for a folder that the server does not have. */
export const boxOf = folder => state.mailboxes.find(box => Object.hasOwn(ROLES, folder) ? box.role === ROLES[folder] : box.role === null && box.id === folder)
export const isIn = (letter, folder) => letter.mailboxIds[boxOf(folder)?.id] === true

/** What the server is asked for the list on the screen, or `null` when it has no such list. A search looks through all letters. */
function filterOf({ folder, query, only }) {
  if (!state.mailboxes.length) return null // nothing is asked before the folders are there
  const filter = {}
  if (!query && folder === 'Starred') filter.hasKeyword = '$flagged'
  else if (!query) {
    const box = boxOf(folder)
    if (!box) return null
    filter.inMailbox = box.id
  }
  if (only === 'unread') filter.notKeyword = '$seen'
  if (only === 'starred') filter.hasKeyword = '$flagged'
  return filter
}

/** Whether a letter belongs to the list on the screen. `keep` is the open one: it stays among the unread after it was read. */
function fits(letter, filter, keep) {
  const { folder, query } = state
  if (filter.inMailbox && !letter.mailboxIds[filter.inMailbox]) return false
  if (filter.hasKeyword && !letter.keywords[filter.hasKeyword]) return false
  if (filter.notKeyword && letter.keywords[filter.notKeyword] && letter.id !== keep) return false
  if (!query) return Object.hasOwn(ROLES, folder) || !isIn(letter, 'Trash')
  const people = [letter.from, ...letter.to ?? [], ...letter.cc ?? []].filter(Boolean).flatMap(p => [p.name, p.address])
  const text = [...people, letter.subject, letter.snippet, ...letter.attachmentNames ?? []].join(' ').toLowerCase()
  return query.toLowerCase().split(/\s+/).every(word => text.includes(word))
}

// The server promises no order within an hour. There the sender's own time decides, and then the id, so that a list never jumps.
const newestFirst = (a, b) => b.receivedHour - a.receivedHour || (b.date ?? 0) - (a.date ?? 0) || b.id.length - a.id.length || (a.id < b.id ? 1 : -1)

/** `[letter's map, entry]` of a key such as `keywords/$seen`. */
const at = (letter, key) => { const [map, entry] = key.split('/'); return [letter[map], entry] }
const valueNow = (letter, key) => { const [map, entry] = at(letter, key); return map[entry] ?? null }

/** A letter after a patch of `encryptedEmailSet`. */
function patched(letter, patch) {
  const next = { ...letter, mailboxIds: { ...letter.mailboxIds }, keywords: { ...letter.keywords } }
  for (const [key, value] of Object.entries(patch)) {
    const [map, entry] = at(next, key)
    if (value) map[entry] = true; else delete map[entry]
  }
  return next
}

/**
 * @param {import('../../port/port.js').Port} core
 * @param {{changed: () => void, navigate: () => Promise<void>}} window
 */
export function createStore(core, { changed, navigate }) {
  /** What the server last said, by id. */
  const letters = new Map()
  /** The changes without an answer, in their order. */
  const waiting = []
  /** How far each list is loaded, by its filter: down to `hour`, or `done`. */
  const views = new Map()
  let token = null, boxes = null, live = null, begun = false, ended = false
  let trouble = null, failedWith = null, timer, wait = FIRST_WAIT, tail = Promise.resolve()

  const call = (name, args) => { if (ended) throw new PortError('signedOut'); return core[name](args) }
  /** A job may still have been in the queue when the session ended. */
  const folders = () => { if (ended) throw new PortError('signedOut'); return navigate() }
  const entries = () => Math.min(state.me.limits?.entries ?? LIMITS.entries, LIMITS.entries)
  const parts = list => Array.from({ length: Math.ceil(list.length / entries()) }, (_, i) => list.slice(i * entries(), (i + 1) * entries()))

  // --- One job after the other: an answer never meets the state of a later one.

  function inTurn(job) {
    const run = tail.then(job)
    tail = run.catch(() => {})
    return run
  }
  /** An error that is no answer of the server is a fault in our code. It goes to the console, and what waits goes on. */
  function report(e) { if (e.name !== 'PortError') globalThis.reportError?.(e) }
  /** Keeps why the letters do not come, and tries again by itself where that can help. */
  function failed(e) {
    report(e)
    if (ended) return
    trouble = e.name === 'PortError' ? e.type : 'fault'
    failedWith = state.mailboxes
    clearTimeout(timer)
    if (refused(e) || !['notKnown', 'serverUnavailable'].includes(trouble)) return
    again(LONGEST_WAIT)
  }
  function again(longest) {
    if (ended) return
    clearTimeout(timer)
    timer = setTimeout(connect, wait)
    wait = Math.max(wait, Math.min(wait * 2, longest))
  }
  const draw = () => { if (!ended) changed() }
  const attempt = job => inTurn(async () => {
    try { if (await job() === false) return } catch (e) { failed(e) }
    draw()
  })

  // --- What the server has

  async function fetch(ids) {
    for (const part of parts(ids)) await fetchPart(part)
  }
  async function fetchPart(ids) {
    try {
      for (const letter of (await call('encryptedEmailGet', { ids })).list) letters.set(letter.id, letter)
    } catch (e) {
      // The answer would be too long (`ui-endpoints.md` 10.3): half the letters at a time.
      if (e.type !== 'requestTooLarge' || ids.length < 2) throw e
      const half = ids.length >> 1
      await fetchPart(ids.slice(0, half))
      await fetchPart(ids.slice(half))
    }
  }

  /** Brings the letters up to date with every device. */
  async function sync() {
    if (token === null) return
    try {
      for (let more = true; more;) {
        const changes = await call('encryptedEmailChanges', { sinceState: token })
        await fetch([...changes.created, ...changes.updated])
        for (const id of changes.destroyed) letters.delete(id)
        token = changes.newState
        more = changes.hasMoreChanges
      }
    } catch (e) {
      if (e.type !== 'cannotCalculateChanges') throw e
      letters.clear()
      views.clear()
      token = null
    }
  }

  /** Loads the next letters of a list. It goes on by the hour and not by the position, which moves with every change of another device. */
  async function loadPage(view) {
    const size = entries(), before = view.loaded ? { beforeHour: view.hour + 1 } : {}
    let behind = false
    for (let position = 0; ;) {
      const { ids, queryState } = await call('encryptedEmailQuery', { filter: { ...view.filter, ...before }, position, limit: size })
      token ??= queryState
      behind ||= queryState !== token
      await fetch(ids.filter(id => !letters.has(id)))
      const hour = Math.min(...ids.map(id => letters.get(id)?.receivedHour ?? Infinity))
      if (ids.length < size) view.done = true
      else if (view.loaded && hour === view.hour) { position += size; continue } // this one hour has more letters than a page
      view.hour = hour
      view.loaded = true
      break
    }
    if (behind) await sync()
  }

  function viewNow() {
    const filter = filterOf(state)
    if (!filter) return { none: true, loaded: state.mailboxes.length > 0 }
    const key = JSON.stringify(filter)
    if (!views.has(key)) views.set(key, { filter, loaded: false, done: false, busy: false, hour: Infinity })
    return views.get(key)
  }
  function load(view) {
    if (view.none || view.done || view.busy || trouble) return
    view.busy = true
    attempt(async () => {
      try { await loadPage(view) } finally { view.busy = false }
    })
  }

  // --- News and the connection

  /** Opens the news and catches up with what happened before. After a failure, or with `all`, it asks for the folders and numbers too. */
  function connect({ all = false } = {}) {
    begun = true
    failedWith = null
    clearTimeout(timer)
    return attempt(async () => {
      if (trouble || all) await folders()
      live?.close?.()
      live = null
      try { await listen() } catch (e) {
        live = null
        if (e.type !== 'notFound') throw e // a server without news: "Check mail" is left
      }
      await sync()
      trouble = null
    })
  }
  async function listen() {
    const mine = { since: Date.now() }
    live = mine
    const socket = await call('newsOpen', {
      dataTypes: ['Mailbox', 'EncryptedEmail'],
      onChange: now => attempt(async () => {
        if (live !== mine || (now.Mailbox === boxes && now.EncryptedEmail === token)) return false
        await sync()
        await folders()
        boxes = now.Mailbox
      }),
      onClose({ code }) {
        if (live !== mine) return
        live = null
        if (Date.now() - mine.since >= STEADY) wait = FIRST_WAIT
        attempt(async () => {
          await sync()
          await folders()
          // 1008: the server ended it, or another tab of this browser has the news now. To open it again would take it from that tab.
          if (code !== 1008 && !live) again(LONGEST_NEWS_WAIT)
        })
      },
    })
    mine.close = socket.close
    if (ended) socket.close()
  }

  // --- Changes of this device

  /** A letter as the screens show it: with the changes that have no answer yet. */
  function find(id) {
    const letter = letters.get(id)
    return letter && waiting.reduce((l, patches) => patches.has(id) ? patched(l, patches.get(id)) : l, letter)
  }
  const isDone = (id, patch) => Object.entries(patch).every(([key, value]) => valueNow(letters.get(id), key) === value)

  /**
   * Changes letters. They show it at once. What the server refuses is put back; after a lost answer the server is asked what it has.
   * @param {Map<string, Record<string, true|null>>} patches by letter
   * @returns {Promise<{done: string[], problem: string|null, undo: Map<string, Record<string, true|null>>}>} `done` has only what the
   *   server is known to have, and `undo` takes just that back. `problem` is `ended` when the window already says why
   */
  function update(patches) {
    const before = new Map([...patches.keys()].filter(id => letters.has(id)).map(id => [id, find(id)]))
    waiting.push(patches)
    draw()
    return inTurn(async () => {
      let problem = null
      const ran = new Set()
      try {
        for (const part of parts([...patches])) {
          const { notUpdated } = await call('encryptedEmailSet', { update: Object.fromEntries(part) })
          for (const [id, patch] of part) {
            if (notUpdated[id]) problem ??= notUpdated[id].type
            else {
              ran.add(id)
              if (letters.has(id)) letters.set(id, patched(letters.get(id), patch))
            }
          }
        }
      } catch (e) {
        problem = why(e)
      }
      waiting.splice(waiting.indexOf(patches), 1)
      await afterwards()
      // When something failed, letters that were already so do not count as changed.
      const same = id => problem !== null && Object.entries(patches.get(id)).every(([key, value]) => valueNow(before.get(id), key) === value)
      // A letter that is not here any more (the server could not say what changed) has the word of the server, and no way back.
      const done = [...before.keys()].filter(id => letters.has(id) ? isDone(id, patches.get(id)) && !same(id) : ran.has(id))
      const undo = new Map(done.filter(id => letters.has(id)).map(id => [id, Object.fromEntries(Object.keys(patches.get(id)).map(key => [key, valueNow(before.get(id), key)]))]))
      return { done, problem, undo }
    })
  }
  function why(e) {
    report(e)
    if (ended || refused(e)) return 'ended'
    return e.name === 'PortError' ? e.type : 'notKnown' // it may have run
  }
  async function afterwards() {
    try {
      await sync()
      await folders()
    } catch (e) { failed(e) }
    draw()
  }

  /** Makes a folder or a label. Gives back why not, or `null`. */
  const create = box => inTurn(async () => {
    let problem = null
    try {
      problem = (await call('mailboxSet', { create: { new: box } })).notCreated.new?.type ?? null
    } catch (e) { problem = why(e) }
    await afterwards()
    return problem
  })

  const each = (ids, patch) => new Map(ids.map(id => [id, patch]))

  return {
    /** Connects now, also when it was going to try again later. */
    connect,
    /** As `connect`, and asks for the folders and numbers in any case. */
    check: () => connect({ all: true }),
    find,
    /** As `find`, and asks the server for a letter that no list has loaded, such as one of a conversation. It throws what the port throws. */
    open: async id => find(id) ?? inTurn(async () => {
      await fetch([id])
      return find(id)
    }),
    update,
    get trouble() { return trouble },
    /** Whether the list on the screen has its first letters. */
    get loaded() { return viewNow().loaded },
    /** Loads the list on the screen, if that has not begun. It connects as soon as the folders are there. */
    ensure() {
      const view = viewNow()
      // Folders that came after a failure mean that the server answers again: C08's "Try again" loads them.
      if ((!begun || (failedWith && failedWith !== state.mailboxes)) && state.mailboxes.length) connect()
      if (!view.loaded) load(view)
    },
    /** Loads more of it, for a member who comes to its end. */
    more() {
      const view = viewNow()
      if (view.loaded) load(view)
    },
    /** The letters of the list on the screen, newest first, as far as they are loaded without a gap. */
    rows(keep = null) {
      const view = viewNow()
      if (view.none || !view.loaded) return []
      return [...letters.keys()].map(find).filter(l => (view.done || l.receivedHour >= view.hour) && fits(l, view.filter, keep)).sort(newestFirst)
    },
    mark: (ids, keyword, on) => update(each(ids, { ['keywords/' + keyword]: on || null })),
    /** Puts letters into one folder. They leave every other folder, also one that another device just chose, and keep their labels. */
    async move(ids, folder) {
      if (!Object.hasOwn(ROLES, folder)) return { done: [], problem: 'notFound', undo: new Map() }
      // A new account has only the Inbox and Spam. Another device may make the same folder meanwhile, so only the result counts.
      const problem = boxOf(folder) ? null : await create({ name: folder, role: ROLES[folder] })
      if (!boxOf(folder)) return { done: [], problem, undo: new Map() }
      const target = boxOf(folder).id
      return update(each(ids, Object.fromEntries(state.mailboxes.filter(box => box.role !== null).map(({ id }) => ['mailboxIds/' + id, id === target || null]))))
    },
    /** Gives a letter this label and takes its others: the prototype has one label for a letter. */
    label(id, label) {
      const others = state.mailboxes.filter(box => box.role === null && find(id).mailboxIds[box.id])
      return update(each([id], { ...Object.fromEntries(others.map(box => ['mailboxIds/' + box.id, null])), ['mailboxIds/' + label]: true }))
    },
    createLabel: name => create({ name, sort: Math.max(0, ...state.mailboxes.map(box => box.sort + 1)) }),
    /** The session has ended. */
    end() {
      ended = true
      clearTimeout(timer)
      live?.close?.()
      letters.clear()
      views.clear()
      waiting.length = 0
    },
  }
}
