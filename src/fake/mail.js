// Mailboxes, opened letters, attachments and news (SCR-061, 1 to 3; `ui-endpoints.md` 7.5 and 10).
import { LIMITS, PortError } from '../port/port.js'
import { atMostEntries, bool, bytes, createKey, idOf, integer, list, map, matches, members, numbered, numberOf, object, oneOf, orNull, text } from './strict.js'

const KEYWORDS = ['$seen', '$flagged', '$answered', '$forwarded', '$draft']
const isMailbox = numbered('m'), isLetter = numbered('e'), isState = numbered('s')
const keyword = oneOf(...KEYWORDS)
const name = text(1, LIMITS.nameBytes) // shortcut: the limit is the server's for the encrypted name; tighten when O-10 fixes its overhead
const sort = integer(0, 2 ** 31 - 1)
const isRole = oneOf('inbox', 'junk', 'sent', 'drafts', 'trash', 'archive')
const isThread = matches(/^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/)
const isFunction = f => typeof f === 'function'

/** A letter is charged as the next of these, in KiB (`sizeBucket` 0 to 7). */
const BUCKETS = [4, 16, 64, 256, 1024, 4096, 16384, 65536]
const bucketOf = size => {
  const found = BUCKETS.findIndex(kib => size <= kib * 1024)
  return found < 0 ? 7 : found
}
/** What a letter of this size takes of the storage. */
export const charged = size => BUCKETS[bucketOf(size)] * 1024

/** How far `letterOpen` gets, by the `outcome` of a letter. */
const OUTCOMES = {
  good: { stage: 3, check: 'checked' },
  notVerified: { stage: 3, check: 'notVerified' },
  cannotCheck: { stage: 2, check: 'notChecked' },
  bodyFails: { stage: 2, check: 'failed' },
  listFails: { stage: 1, check: 'failed' },
}

/** What a type has, and its numbered changes. The number of the change that made an object is its id (SCR-038). */
function table(items, last = 0) {
  const rows = new Map(items.map(item => [item.n, item]))
  const changes = [...rows.keys()].sort((a, b) => a - b).map(n => ({ n, id: n, kind: 'created' }))
  let state = Math.max(last, 0, ...rows.keys())
  return {
    rows,
    get state() { return state },
    log(kind, id = state + 1) {
      changes.push({ n: ++state, id, kind })
      return id
    },
    since(from, most) {
      const net = new Map()
      let to = state, more = false, before = from
      for (const { n, id, kind } of changes) {
        if (n <= from) continue
        if (!net.has(id) && net.size === most) { to = before; more = true; break }
        const was = net.get(id)
        net.set(id, was === 'created' ? (kind === 'destroyed' ? 'gone' : 'created') : kind)
        before = n
      }
      return { to, more, ids: kind => [...net].filter(([, k]) => k === kind).map(([id]) => id) }
    },
  }
}

const byNumber = ([a], [b]) => numberOf(a) - numberOf(b)
const wrong = property => ({ type: 'invalidProperties', properties: [property] })
const truths = keys => Object.fromEntries([...keys].map(k => [k, true]))

export function mail(world, door, data) {
  const boxes = table(data.mailboxes.map((box, i) => ({ role: null, parentId: null, sort: 0, ...box, n: i + 1 })))
  const letters = table(data.letters.map(stored), data.letterState)

  function stored(l) {
    const attachments = (l.attachments ?? []).map((a, i) => ({ ...a, id: String(i + 1) }))
    const size = bytes(l.text) + bytes(l.html ?? '') + attachments.reduce((sum, a) => sum + a.bytes.length, 0)
    return {
      cc: [], html: null, auth: null, spam: false, threadId: null, thread: null, outcome: 'good', snippet: l.text.slice(0, 120),
      sizeBucket: bucketOf(size),
      ...l, attachments, mailboxes: new Set(l.mailboxes), keywords: new Set(l.keywords),
    }
  }

  const states = () => ({ Mailbox: idOf('s', boxes.state), EncryptedEmail: idOf('s', letters.state) })

  /** Runs a change and tells every open socket if a state moved. */
  function changing(work) {
    const before = states()
    const result = work()
    const after = states()
    for (const { socket } of world.apps) {
      if (socket?.types.some(type => before[type] !== after[type])) tell(socket)
    }
    return result
  }
  function tell(socket) {
    const now = states()
    if (socket.types.length) world.later(socket, () => socket.onChange(Object.fromEntries(socket.types.map(type => [type, now[type]]))))
  }

  function changes(of, letter, args) {
    members(args, { sinceState: isState }, { maxChanges: orNull(integer(1)) })
    const from = numberOf(args.sinceState)
    if (from > of.state) throw new PortError('cannotCalculateChanges')
    const { to, more, ids } = of.since(from, Math.min(args.maxChanges ?? LIMITS.changes, LIMITS.changes))
    const named = kind => ids(kind).map(n => idOf(letter, n))
    return {
      oldState: args.sinceState, newState: idOf('s', to), hasMoreChanges: more,
      created: named('created'), updated: named('updated'), destroyed: named('destroyed'),
    }
  }

  function get(of, letter, ids, view) {
    const wanted = ids ?? [...of.rows.keys()].sort((a, b) => a - b).map(n => idOf(letter, n))
    const found = [], notFound = []
    for (const id of new Set(wanted)) {
      const row = of.rows.get(numberOf(id))
      if (row) found.push(view(row)); else notFound.push(id)
    }
    return { state: idOf('s', of.state), list: found, notFound }
  }

  /** The common part of the two `/set`: `run` fills the answer, entry by entry. */
  function set(of, args, answer, run) {
    if (args.ifInState != null && args.ifInState !== idOf('s', of.state)) throw new PortError('stateMismatch')
    const oldState = idOf('s', of.state)
    changing(() => run(answer))
    return { oldState, newState: idOf('s', of.state), ...answer }
  }

  function parentFits(parentId, child) {
    for (let at = parentId; at !== null; at = boxes.rows.get(numberOf(at)).parentId) {
      if (!boxes.rows.has(numberOf(at)) || numberOf(at) === child) return false
    }
    return true
  }

  function addBox({ name, role = null, parentId = null, sort = 0 }) {
    const n = boxes.log('created')
    boxes.rows.set(n, { n, role, name, parentId, sort })
    return n
  }

  function addLetter(l) {
    return changing(() => {
      const n = letters.log('created')
      letters.rows.set(n, stored({ ...l, n }))
      return idOf('e', n)
    })
  }
  const inbox = role => [...boxes.rows.values()].find(b => b.role === role).n

  // --- Letters

  function row(app, l) {
    const { stage, check } = l.outcome === 'listFails' ? OUTCOMES.listFails : app.checks.get(l.n) ?? { stage: 1, check: 'notChecked' }
    const claim = value => check === 'failed' ? null : value
    return {
      id: idOf('e', l.n), mailboxIds: truths([...l.mailboxes].map(n => idOf('m', n))), keywords: truths(l.keywords),
      receivedHour: l.receivedHour, sizeBucket: l.sizeBucket, threadId: l.threadId, stage, check,
      from: claim(l.from), to: claim(l.to), cc: claim(l.cc), subject: claim(l.subject), date: claim(l.date), snippet: claim(l.snippet),
      attachmentNames: claim(l.attachments.map(a => a.name)), spam: claim(l.spam),
    }
  }

  function letter(id) {
    const l = letters.rows.get(numberOf(id))
    if (!l) throw new PortError('notFound')
    return l
  }

  const patchKey = key => {
    const [, map, entry] = /^(mailboxIds|keywords)\/(.*)$/.exec(key) ?? []
    return map === 'keywords' ? keyword(entry) : map === 'mailboxIds' && isMailbox(entry)
  }

  function patchLetter(l, patch) {
    const boxesOf = new Set(l.mailboxes), words = new Set(l.keywords)
    for (const [key, value] of Object.entries(patch)) {
      const [name, entry] = key.split('/')
      const target = name === 'keywords' ? words : boxesOf
      const member = name === 'keywords' ? entry : numberOf(entry)
      if (value === null) target.delete(member); else target.add(member)
    }
    if (!boxesOf.size || [...boxesOf].some(n => !boxes.rows.has(n))) return wrong('mailboxIds')
    const same = (a, b) => a.size === b.size && [...a].every(x => b.has(x))
    if (!same(boxesOf, l.mailboxes) || !same(words, l.keywords)) {
      l.mailboxes = boxesOf
      l.keywords = words
      letters.log('updated', l.n)
    }
    return null
  }

  const functions = {
    mailboxGet(app, args) {
      atMostEntries(args?.ids)
      members(args, { ids: orNull(list(isMailbox)) })
      return get(boxes, 'm', args.ids, ({ n, role, name, parentId, sort }) => ({ id: idOf('m', n), role, name, parentId, sort }))
    },
    mailboxChanges: (app, args) => changes(boxes, 'm', args),

    mailboxSet(app, args) {
      atMostEntries(args?.create, args?.update, args?.destroy)
      members(args, {}, {
        ifInState: orNull(isState),
        create: map(createKey, object({ name }, { role: orNull(isRole), parentId: orNull(isMailbox), sort })),
        update: map(isMailbox, object({}, { name, parentId: orNull(isMailbox), sort })),
        destroy: list(isMailbox),
      })
      const answer = { created: {}, notCreated: {}, updated: {}, notUpdated: {}, destroyed: [], notDestroyed: {} }
      return set(boxes, args, answer, () => {
        for (const [key, box] of Object.entries(args.create ?? {}).sort()) {
          const error = boxes.rows.size >= LIMITS.mailboxes ? { type: 'overQuota' }
            : box.role != null && [...boxes.rows.values()].some(b => b.role === box.role) ? wrong('role')
              : !parentFits(box.parentId ?? null) ? wrong('parentId') : null
          if (error) { answer.notCreated[key] = error; continue }
          const { parentId = null, role = null, sort = 0 } = box
          answer.created[key] = {
            id: idOf('m', addBox(box)),
            // what the server set by default, as in the example
            ...('role' in box ? {} : { role }), ...('parentId' in box ? {} : { parentId }), ...('sort' in box ? {} : { sort }),
          }
        }
        for (const [id, patch] of Object.entries(args.update ?? {}).sort(byNumber)) {
          const box = boxes.rows.get(numberOf(id))
          const error = !box ? { type: 'notFound' } : args.destroy?.includes(id) ? { type: 'willDestroy' }
            : 'parentId' in patch && !parentFits(patch.parentId, box.n) ? wrong('parentId') : null
          if (error) { answer.notUpdated[id] = error; continue }
          if (Object.keys(patch).some(key => patch[key] !== box[key])) {
            Object.assign(box, patch)
            boxes.log('updated', box.n)
          }
          answer.updated[id] = null
        }
        for (const id of new Set(args.destroy)) {
          const box = boxes.rows.get(numberOf(id))
          const type = !box ? 'notFound' : box.role === 'inbox' || box.role === 'junk' ? 'forbidden'
            : [...boxes.rows.values()].some(b => b.parentId === id) ? 'mailboxHasChild'
              : [...letters.rows.values()].some(l => l.mailboxes.has(box.n)) ? 'mailboxHasEmail' : null
          if (type) { answer.notDestroyed[id] = { type }; continue }
          boxes.rows.delete(box.n)
          boxes.log('destroyed', box.n)
          answer.destroyed.push(id)
        }
      })
    },

    encryptedEmailQuery(app, args) {
      members(args, {}, {
        filter: orNull(object({}, {
          inMailbox: isMailbox, hasKeyword: keyword, notKeyword: keyword, afterHour: integer(0), beforeHour: integer(0),
        })),
        sort: orNull(list(object({ property: oneOf('receivedHour'), isAscending: bool }), 1, 1)),
        position: integer(0), limit: orNull(integer(0)), calculateTotal: bool,
      })
      const f = args.filter ?? {}, up = args.sort?.[0].isAscending ? 1 : -1, position = args.position ?? 0
      const found = [...letters.rows.values()].filter(l =>
        (!f.inMailbox || l.mailboxes.has(numberOf(f.inMailbox))) && (!f.hasKeyword || l.keywords.has(f.hasKeyword)) &&
        (!f.notKeyword || !l.keywords.has(f.notKeyword)) && l.receivedHour >= (f.afterHour ?? 0) && l.receivedHour < (f.beforeHour ?? Infinity))
      found.sort((a, b) => up * (a.receivedHour - b.receivedHour || a.n - b.n))
      const cut = args.limit == null || args.limit > LIMITS.entries
      return {
        queryState: idOf('s', letters.state), canCalculateChanges: false, position,
        ids: found.slice(position, position + (cut ? LIMITS.entries : args.limit)).map(l => idOf('e', l.n)),
        ...(args.calculateTotal ? { total: found.length } : {}),
        ...(cut ? { limit: LIMITS.entries } : {}),
      }
    },
    encryptedEmailGet(app, args) {
      atMostEntries(args?.ids)
      members(args, { ids: list(isLetter) })
      return get(letters, 'e', args.ids, l => row(app, l))
    },
    encryptedEmailChanges: (app, args) => changes(letters, 'e', args),

    encryptedEmailSet(app, args) {
      atMostEntries(args?.update, args?.destroy)
      members(args, {}, {
        ifInState: orNull(isState), update: map(isLetter, map(patchKey, oneOf(true, null))), destroy: list(isLetter),
      })
      const answer = { updated: {}, notUpdated: {}, destroyed: [], notDestroyed: {} }
      return set(letters, args, answer, () => {
        for (const [id, patch] of Object.entries(args.update ?? {}).sort(byNumber)) {
          const l = letters.rows.get(numberOf(id))
          const error = !l ? { type: 'notFound' } : args.destroy?.includes(id) ? { type: 'willDestroy' } : patchLetter(l, patch)
          if (error) answer.notUpdated[id] = error; else answer.updated[id] = null
        }
        for (const id of new Set(args.destroy)) {
          answer.notDestroyed[id] = { type: letters.rows.has(numberOf(id)) ? 'forbidden' : 'notFound' }
        }
      })
    },

    threadGet(app, args) {
      atMostEntries(args?.ids)
      members(args, { ids: list(isThread) })
      const found = [], notFound = []
      for (const id of new Set(args.ids)) {
        const emailIds = [...letters.rows.values()].filter(l => l.threadId === id)
          .sort((a, b) => a.receivedHour - b.receivedHour || a.n - b.n).slice(-LIMITS.threadLetters).map(l => idOf('e', l.n))
        if (emailIds.length) found.push({ id, emailIds }); else notFound.push(id)
      }
      return { list: found, notFound }
    },

    letterOpen(app, args) {
      door(app)
      members(args, { id: isLetter })
      const l = letter(args.id)
      app.checks.set(l.n, OUTCOMES[l.outcome])
      const { stage, check } = OUTCOMES[l.outcome]
      // The device works out the conversation of a letter that it has checked, and writes it for all devices
      if (check === 'checked' && l.thread && l.threadId === null) {
        changing(() => {
          l.threadId = l.thread
          letters.log('updated', l.n)
        })
      }
      const open = stage === 3
      return {
        ...row(app, l),
        text: open ? l.text : null,
        html: open ? l.html : null,
        attachments: open ? l.attachments.map(({ id, name, type, bytes }) => ({ id, name, type, size: bytes.length })) : null,
        auth: check === 'checked' ? l.auth : null,
      }
    },
    attachmentGet(app, args) {
      door(app)
      members(args, { id: isLetter, attachmentId: text(1) })
      const l = letter(args.id)
      if (app.checks.get(l.n)?.check !== 'checked') throw new PortError('notChecked')
      const file = l.attachments.find(a => a.id === args.attachmentId)
      if (!file) throw new PortError('notFound')
      return file.bytes
    },

    newsOpen(app, args) {
      door(app)
      members(args, { dataTypes: orNull(list(text(0))), onChange: isFunction }, { onClose: isFunction })
      world.closeSocket(app)
      const types = ['Mailbox', 'EncryptedEmail'].filter(type => args.dataTypes === null || args.dataTypes.includes(type))
      const socket = { types, onChange: args.onChange, onClose: args.onClose }
      app.socket = socket
      tell(socket)
      return {
        close() {
          socket.closed = true
          if (app.socket === socket) app.socket = null
        },
      }
    },
  }

  return {
    functions,
    /** The storage that all letters take, in bytes. */
    used: () => [...letters.rows.values()].reduce((sum, l) => sum + BUCKETS[l.sizeBucket] * 1024, 0),
    /** A new account has no mailbox before its first login (SCR-070, decision 6). */
    firstLogin() {
      if (boxes.rows.size) return
      changing(() => {
        addBox({ role: 'inbox', name: 'Inbox' })
        addBox({ role: 'junk', name: 'Spam', sort: 1 })
      })
    },
    controls: {
      /**
       * A letter arrives.
       * @param {{from: object, subject: string, text: string, to?: object[], cc?: object[], html?: string, attachments?: object[],
       *   auth?: object, spam?: boolean, threadId?: string, outcome?: keyof typeof OUTCOMES}} letter with `spam` it goes to the mailbox `junk`,
       *   and `threadId` counts from when a device has checked it
       * @returns {string} its id
       */
      deliver({ threadId = null, ...letter }) {
        if (letter.outcome && !Object.hasOwn(OUTCOMES, letter.outcome)) throw new TypeError(`no outcome ${letter.outcome}`)
        if (threadId !== null && !isThread(threadId)) throw new TypeError('threadId has 43 characters')
        return addLetter({
          to: [world.me], date: world.now, ...letter, thread: threadId,
          keywords: [], mailboxes: [inbox(letter.spam ? 'junk' : 'inbox')], receivedHour: Math.floor(world.now / 3600),
        })
      },
    },
  }
}
