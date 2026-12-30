// Mail in the browser: both ends of the login, the two forms of a session, and web words (SCR-082, form A).
import { APP_ONLY, LIMITS, PortError } from '../port/port.js'
import { bool, hexId, list, matches, members, oneOf, text } from './strict.js'

const DONE = { done: true }
const PICTURE = matches(/^inkfoldmail-web:1:[A-Za-z0-9_-]{21}[AQgw]:[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/)

// Published test phrases of twelve words. Never use one for a real account.
const PHRASES = [
  'legal winner thank year wave sausage worth useful legal winner thank yellow',
  'letter advice cage absurd amount doctor acoustic avoid letter advice cage above',
  'zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo wrong',
].map(phrase => phrase.split(' '))

/** Of `APP_ONLY` the page's listener refuses these and does not have the others (404); and what only it has (SCR-082, 1.2). */
const FORBIDDEN = ['deviceSet', 'deviceRevoke']
const PAGES = ['webBrowser', 'webLogin', 'webCollect']

const tooWeak = password => [...password].length < LIMITS.webPasswordChars

export function web(world, door, devices) {
  /** Remembered browsers and sessions that forget, by id. @type {Map<string, object>} */
  const rows = new Map()
  /** The web device; without one web access is off. */
  let access = null
  /** The web words and the browser made ahead for them. */
  let paper = null
  let made = 0
  /** The account's one open request. */
  let request = null

  /** A session that forgets is deleted, a remembered browser rests. Every tab of it is signed out. */
  function end(id) {
    const row = rows.get(id)
    if (!row) return
    if (row.remembered) row.resting = true; else rows.delete(id)
    for (const app of world.apps) if (app.page && app.id === id) world.signOut(app)
  }
  function endAll() { for (const id of [...rows.keys()]) end(id) }
  function begin(id, row) { rows.set(id, { id, begun: world.now, used: world.now, ...row }) }

  /** What goes with a device that was revoked just now. The browsers of an app or a web device are revoked one by one: `reach`. */
  function gone({ id, kind }) {
    if (kind === 3) {
      end(id)
      rows.delete(id)
      if (paper?.id === id) paper = null
      return
    }
    if (kind === 2 && id !== access) return // a new one has taken its place
    endAll()
    request = null
    if (id === access) access = paper = null
  }

  const isOpen = r => r !== null && r === request && world.now < r.expires
  function confirmed(app) {
    if (!app.confirm) throw new PortError('outOfTurn')
    if (!isOpen(app.confirm) || app.confirm.state !== 'waiting') throw new PortError('notFound')
    return app.confirm
  }

  const functions = {
    // --- The page

    webBrowser(app, args) {
      members(args, {})
      return { canRemember: app.canRemember, known: app.entry !== null }
    },
    webLogin(app, args) {
      members(args, { login: text(1), password: text(1), remember: bool, way: oneOf('device', 'words') })
      if (args.remember && !app.canRemember) throw new PortError('notRequest')
      if (args.login !== world.username || args.password !== world.password || world.state !== 'active' || !access ||
        (args.way === 'words' && !paper)) throw new PortError('loginFailed')
      const bytes = devices.draw(16), id = [...bytes].map(b => b.toString(16).padStart(2, '0')).join('')
      const picture = args.way === 'words' ? null : `inkfoldmail-web:1:${devices.base64url(bytes)}:${devices.base64url(devices.draw(32))}`
      request = {
        id, picture, remember: args.remember, entry: rows.has(app.entry) ? app.entry : id, paper: args.way === 'words' ? paper : null,
        time: world.now, expires: world.now + LIMITS.webRequestSeconds, state: 'waiting',
      }
      app.request = request
      if (app.signedIn) rows.get(app.id).stale = false
      // The page keeps the key and the id before it shows the picture, so a login that nobody collects is not lost
      if (args.remember && picture) app.entry = request.entry
      return { picture }
    },
    webCollect(app, args) {
      members(args, {}, { words: list(text(0)) })
      const mine = app.request
      if (!mine) throw new PortError('outOfTurn')
      if (!mine.paper !== !args.words) throw new PortError('notRequest')
      if (mine.paper && args.words.join(' ') !== mine.paper.words.join(' ')) throw new PortError('wrongWords')
      if (!isOpen(mine) || (mine.paper && mine.paper !== paper)) throw new PortError('keyNotAccepted')
      if (!mine.paper && mine.state === 'waiting') return { state: 'waiting' }
      request = null
      const remembered = mine.paper ? mine.remember : mine.allowed
      world.signOut(app)
      if (remembered) {
        app.id = app.entry = mine.paper?.id ?? mine.entry
        if (mine.paper) end(app.id)
        Object.assign(rows.get(app.id), { resting: false, used: world.now })
      } else {
        const others = [...rows.values()].filter(r => !r.remembered).sort((a, b) => a.used - b.used)
        if (others.length >= LIMITS.webSessions) end(others[0].id)
        app.id = mine.id
        begin(mine.id, { remembered: false, resting: false })
      }
      app.signedIn = true
      return { state: 'signedIn', remembered }
    },

    // --- Both

    webSessions(app, args) {
      door(app)
      members(args, {})
      return {
        list: [...rows.values()].map(({ id, begun, used, remembered, resting }) => ({ id, begun, used, remembered, resting, forWords: id === paper?.id, current: id === app.id })),
      }
    },
    webEnd(app, args) {
      door(app)
      members(args, { ids: list(hexId, 1, 16) })
      args.ids.forEach(end)
      return DONE
    },

    // --- The app

    webAccess(app, args) {
      door(app)
      members(args, {})
      return { on: access !== null }
    },
    webAccessSet(app, args) {
      door(app)
      members(args, { on: bool })
      if (args.on === (access !== null)) return { done: true, notRecorded: [] }
      if (!args.on) {
        devices.needsEdge()
        return { done: true, notRecorded: devices.revokeAll(devices.reach([access])) }
      }
      if (!world.capabilities.web) throw new PortError('notFound')
      if (!world.fromLogin(app)) throw new PortError('forbidden')
      if (tooWeak(world.password)) throw new PortError('weakPassword')
      devices.needsEdge()
      if (devices.listed().length >= LIMITS.devices) throw new PortError('tooManyDevices')
      access = devices.newId()
      devices.add({}, access, 2)
      return { done: true, notRecorded: [] }
    },
    webWordsMake(app, args) {
      door(app)
      members(args, {})
      if (!access || !world.capabilities.web) throw new PortError('notFound')
      if (!world.fromLogin(app)) throw new PortError('forbidden')
      devices.needsEdge()
      const old = paper ? [paper.id] : []
      if (devices.listed().length - (devices.hasRoom(old) ? old.length : 0) >= LIMITS.devices) throw new PortError('tooManyDevices')
      const notRecorded = devices.revokeAll(old)
      paper = { words: PHRASES[made++ % PHRASES.length], id: devices.newId() }
      devices.add({}, paper.id, 3)
      begin(paper.id, { remembered: true, resting: true })
      return { words: paper.words, notRecorded }
    },
    webRequest(app, args) {
      door(app)
      members(args, { picture: text(0) })
      if (!world.capabilities.web) throw new PortError('notFound')
      if (!PICTURE(args.picture)) throw new PortError('wrongText')
      app.confirm = null
      if (!isOpen(request) || request.paper || request.state !== 'waiting') throw new PortError('notFound')
      if (args.picture !== request.picture) throw new PortError('wrongPicture')
      app.confirm = request
      return { remember: request.remember, known: rows.has(request.entry), time: request.time }
    },
    webApprove(app, args) {
      door(app)
      members(args, { remember: bool })
      const asked = confirmed(app)
      if (args.remember && !asked.remember) throw new PortError('notRequest')
      if (args.remember && !rows.has(asked.entry)) {
        // A new entry in the signed list: the checks of a link's approval (SCR-071, 5)
        if (!world.fromLogin(app)) throw new PortError('forbidden')
        devices.needsEdge()
        if (devices.listed().length >= LIMITS.devices) throw new PortError('tooManyDevices')
        devices.add({}, asked.entry, 3)
        begin(asked.entry, { remembered: true, resting: true })
      }
      Object.assign(asked, { state: 'approved', allowed: args.remember })
      return DONE
    },
    webRefuse(app, args) {
      door(app)
      members(args, {})
      confirmed(app)
      request = null
      return DONE
    },
  }

  return {
    functions,
    end, endAll, gone,
    /** If the web device is among these, draws the id of the one that takes its place, so that web access stays on. */
    renew(ids) { return ids.includes(access) ? access = devices.newId() : null },
    /** A password for the web has at least 12 characters (SCR-082, 1.5). The list of common ones is not played. */
    refusesPassword: password => access !== null && tooWeak(password),
    changeKeys() { for (const row of rows.values()) row.stale = true },
    /** Notes a visit. shortcut: counts calls, where the server counts refreshes, so an end can come up to 15 minutes later there. */
    visit(id) { rows.get(id).used = world.now },
    /** Before anything else: does this listener have the call? */
    listener(app, name) {
      if (app.page && FORBIDDEN.includes(name)) {
        door(app)
        throw new PortError('forbidden')
      }
      if (app.page ? APP_ONLY.includes(name) : PAGES.includes(name)) throw new PortError('notFound')
      if (app.page && app.signedIn && name !== 'webBrowser' && name !== 'webLogin' && rows.get(app.id).stale) throw new PortError('keysChanged')
    },
    /** After the clock moved. */
    expire() {
      for (const { id, begun, used, remembered, resting } of [...rows.values()]) {
        const idle = world.now - used
        if (remembered ? !resting && idle >= LIMITS.webRememberSeconds
          : idle >= LIMITS.webIdleSeconds || world.now - begun >= LIMITS.webSessionSeconds) end(id)
      }
    },
    /** A page of a listed browser: signed in unless it rests. */
    open(id) {
      if (!rows.get(id)?.remembered) throw new TypeError('no such browser')
      return !rows.get(id).resting
    },
  }
}
