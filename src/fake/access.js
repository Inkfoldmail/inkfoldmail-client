// Devices, joining, linking and recovery (SCR-061, 10; SCR-070; SCR-071; SCR-101).
import { LIMITS, PortError } from '../port/port.js'
import { atMostEntries, hexId, list, map, matches, members, object, orNull, text } from './strict.js'

const DONE = { done: true }

// The server of the examples of SCR-101. No key here is real.
const HOST = 'vault.example.org', PORT = '443'
const SPKI = 'LXEWQrcmsEQBYnyp-6wy9chTD7GQPMTbAiWHF5IaSIE', IID = 'oaGhoaGhoaGhoaGhoaGhoaGhoaGhoaGhoaGhoaGhoaE'
const INSTALL = 'EBESExQVFhcYGRobHB0eHw', ACC = 'AAECAwQFBgcICQoLDA0ODw', AIK = 'sbGxsbGxsbGxsbGxsbGxsbGxsbGxsbGxsbGxsbGxsbE'
const ROSTER = 'oqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqI', INVITE_SECRET = 'QEFCQ0RFRkdISUpLTE1OTw'
const NAME = 'Example home'

// Published test phrases, known to everybody. Never use one for a real account.
const PHRASES = [
  'letter advice cage absurd amount doctor acoustic avoid letter advice cage absurd amount doctor acoustic avoid letter advice cage absurd amount doctor acoustic bless',
  'zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo vote',
  'hamster diagram private dutch cause delay private meat slide toddler razor book happy fancy gospel tennis maple dilemma loan word shrug inflict delay length',
  'panda eyebrow bullet gorilla call smoke muffin taste mesh discover soft ostrich alcohol speed nation flash devote level hobby quick inner drive ghost inside',
].map(phrase => phrase.split(' '))
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i])

// A last character whose unused bits are zero, so that each value has one spelling.
const B32 = '([A-Za-z0-9_-]{42}[AEIMQUYcgkosw048])', B16 = '([A-Za-z0-9_-]{21}[AQgw])'
const qrText = (kind, ...rest) => new RegExp(`^inkfoldmail://${kind}\\?v=1&h=([a-z0-9.-]+)&port=([1-9][0-9]{0,4})&mode=tailnet&spki=${B32}&${rest.join('&')}$`)
const INVITE = qrText('enrol', `iid=${B32}`, `inst=${B16}`, `acc=${B16}`, `ck=${B32}`, `s=${B16}`)
const LINK = qrText('link', `inst=${B16}`, `acc=${B16}`, `aik=${B32}`, `c=${B32}`, `s=${B16}`)

function readText(pattern, value) {
  const found = value.length <= 512 && pattern.exec(value)
  const parts = found && found[1].split('.')
  if (!found || found[1].length > 253 || Number(found[2]) > 65535 || parts.includes('') || /^[0-9]+$/.test(parts.at(-1))) throw new PortError('wrongText')
  return found.slice(1)
}
const mustBe = (read, expected) => { if (!same(read, expected)) throw new PortError('serverMismatch') }

const password = text(1), words = list(text(0)), handle = text(1)

// Recovery sheets. Their form is not designed; these texts only tell three of them apart.
const SHEETS = { own: 'sample recovery sheet 1', account: 'sample recovery sheet 2', server: 'sample recovery sheet 3' }

export function access(world, door) {
  const invited = world.state === 'invited'
  const invite = { expires: world.now + LIMITS.inviteSeconds, withdrawn: false, used: invited ? null : { app: null } }
  const links = new Map()
  let phrase = 1, seed = 1, roomInList = LIMITS.entries
  world.words = PHRASES[0]

  /** Bytes that only look random. The same calls give the same bytes, so that two pictures of a screen are equal. */
  function draw(n) {
    return Uint8Array.from({ length: n }, () => {
      seed = Math.imul(seed, 1103515245) + 12345 >>> 0
      return seed >>> 16 & 255
    })
  }
  const base64url = b => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')
  const newId = () => [...draw(16)].map(b => b.toString(16).padStart(2, '0')).join('')

  /** Whether this is the last app. A web device or a browser is no help to a member, so they do not count (SCR-071, 7). */
  function lastApp(id, going) {
    const apps = [...world.devices.values()].filter(d => d.kind === 1 && !d.revoked)
    return apps.some(d => d.id === id) && apps.every(d => d.id === id || going.has(d.id))
  }
  /** The devices of the signed list. With a full list a revoked one stays in it. */
  const listed = () => [...world.devices.values()].filter(d => !d.revoked || d.notRecorded)
  function add(app, id, kind = 1) {
    app.id = id
    world.devices.set(id, { id, name: null, created: world.now, revoked: false, kind })
    world.listVersion++
  }
  function revoke(id) {
    const device = world.devices.get(id)
    if (!device.revoked || device.notRecorded) {
      world.listVersion++
      roomInList--
    }
    block(id, null)
  }
  /** Revoked at the server; with a reason the signed list still has it. */
  function block(id, reason) {
    const device = world.devices.get(id), was = device.revoked
    Object.assign(device, { revoked: true, notRecorded: reason })
    for (const app of world.apps) if (app.id === id) world.closeSocket(app)
    if (!was) world.web.gone(device)
  }
  /**
   * With an app go all browsers and the web device, whose key it knew; with the web device all browsers (SCR-082, 1.7 and 1.8; SCR-071,
   * 8). For one that was revoked before, only what the list does not have yet. If the server alone had revoked it, no app has replaced
   * the web device so far.
   */
  function reach(ids) {
    const from = ids.map(id => world.devices.get(id)).filter(d => d.kind !== 3 && listed().includes(d))
    const more = listed().filter(b => b.kind !== 1 && from.some(d => !d.revoked || b.revoked || (b.kind === 2 && d.notRecorded === 'notSigned')))
    return [...new Set([...ids, ...more.map(b => b.id)])]
  }
  /** Revokes all of them. The signed list records all or, without room, none (SCR-069, 6). Gives back those it does not have. */
  function revokeAll(ids) {
    const missing = ids.filter(id => listed().some(d => d.id === id))
    if (hasRoom(missing)) { missing.forEach(revoke); return [] }
    missing.forEach(id => block(id, 'listFull'))
    return missing
  }
  const hasRoom = ids => ids.length <= roomInList
  const needsEdge = () => { if (!world.edge) throw new PortError('edgeUnreachable') }

  /** A link that this device made and that is not over. */
  function ownLink(app, handle) {
    const link = links.get(handle)
    if (!link || link.by !== app || link.state !== 'open' || world.now >= link.expires) throw new PortError('linkUsed')
    return link
  }

  const functions = {
    deviceGet(app, args) {
      atMostEntries(args?.ids)
      members(args, { ids: orNull(list(hexId)) })
      const ids = [...new Set(args.ids ?? [...world.devices.keys()].sort())]
      return {
        list: ids.filter(id => world.devices.has(id)).map(id => {
          const { name, created, revoked, notRecorded = null, kind } = world.devices.get(id)
          return { id, name, created, revoked, notRecorded, kind, current: id === app.id }
        }),
        notFound: ids.filter(id => !world.devices.has(id)),
      }
    },
    deviceSet(app, args) {
      atMostEntries(args?.update)
      members(args, { update: map(hexId, object({ name: orNull(text(1, LIMITS.nameBytes)) })) })
      const answer = { updated: {}, notUpdated: {} }
      for (const [id, { name }] of Object.entries(args.update)) {
        const device = world.devices.get(id)
        if (!device) { answer.notUpdated[id] = { type: 'notFound' }; continue }
        device.name = name
        answer.updated[id] = null
      }
      return answer
    },
    deviceRevoke(app, args) {
      atMostEntries(args?.ids)
      members(args, { ids: list(hexId, 1, LIMITS.devices) })
      const answer = { revoked: [], notRecorded: [], notRevoked: {} }, going = new Set()
      for (const id of new Set(args.ids)) {
        const type = !world.devices.has(id) ? 'notFound' : lastApp(id, going) ? 'forbidden' : null
        if (type) { answer.notRevoked[id] = { type }; continue }
        going.add(id)
      }
      const all = reach([...going])
      // A new web device takes the place of the old one, unless the member revokes that one itself
      const place = listed().length - (hasRoom(all) ? all.filter(id => listed().some(d => d.id === id)).length : 0) < LIMITS.devices
      const renewed = place ? world.web.renew(all.filter(id => !going.has(id))) : null
      answer.notRecorded = revokeAll(all)
      if (renewed) add({}, renewed, 2)
      answer.revoked = all.filter(id => !answer.notRecorded.includes(id))
      return answer
    },

    // --- Joining

    enrolInvite(app, args) {
      members(args, { invite: text(0) })
      const [h, port, spki, iid, inst, acc, ck, s] = readText(INVITE, args.invite)
      mustBe([h, port, spki, iid, inst, ck], [HOST, PORT, SPKI, IID, INSTALL, ROSTER])
      app.enrol = { known: acc === ACC && s === INVITE_SECRET, words: null }
      return { name: NAME, address: world.address }
    },
    enrolWords(app, args) {
      members(args, {})
      if (!app.enrol) throw new PortError('outOfTurn')
      app.enrol.words = PHRASES[2 + phrase++ % 2]
      return { words: app.enrol.words, sheet: SHEETS.own }
    },
    enrolAccount(app, args) {
      members(args, { words, password })
      const mine = app.enrol?.words
      if (!mine) throw new PortError('outOfTurn')
      if (!same(args.words, mine)) throw new PortError('wrongWords')
      if (!app.enrol.known || invite.withdrawn || world.now >= invite.expires) throw new PortError('keyNotAccepted')
      if (invite.used) {
        if (invite.used.app === app && invite.used.words === mine && invite.used.password === args.password) return DONE
        throw new PortError('inviteUsed')
      }
      needsEdge()
      invite.used = { app, words: mine, password: args.password }
      world.password = args.password
      world.words = mine
      add(app, newId())
      return DONE
    },
    enrolActivate(app, args) {
      members(args, {})
      if (!app.enrol?.words) throw new PortError('outOfTurn')
      if (invite.used?.app !== app) throw new PortError('keyNotAccepted')
      if (world.state === 'suspended') throw new PortError('accountSuspended')
      world.state = 'active'
      return DONE
    },

    // --- Linking

    linkCreate(app, args) {
      door(app)
      members(args, {})
      const open = [...links.values()].filter(l => l.state !== 'approved' && world.now < l.expires)
      if (open.length >= LIMITS.openLinks) throw new PortError('limit', { limit: 'maxLinks' })
      const handle = `link ${links.size + 1}`, secret = base64url(draw(16))
      const link = `inkfoldmail://link?v=1&h=${HOST}&port=${PORT}&mode=tailnet&spki=${SPKI}&inst=${INSTALL}&acc=${ACC}&aik=${AIK}&c=${base64url(draw(32))}&s=${secret}`
      const expires = world.now + LIMITS.linkSeconds
      const digits = String(draw(4).reduce((n, b) => n * 256 + b, 0) % 1_000_000).padStart(6, '0')
      links.set(handle, { by: app, secret, expires, digits, state: 'open', tries: LIMITS.digitTries, next: null, deviceId: null, taken: false, revealed: false })
      return { handle, link, expires }
    },
    linkDevice(app, args) {
      members(args, { link: text(0) })
      const [h, port, spki, inst, , , , s] = readText(LINK, args.link)
      mustBe([h, port, spki, inst], [HOST, PORT, SPKI, INSTALL])
      const link = [...links.values()].find(l => l.secret === s)
      if (!link || link.state === 'approved' || world.now >= link.expires) throw new PortError('keyNotAccepted')
      if (link.next && link.next !== app) throw new PortError('linkUsed')
      if (!link.next) {
        link.next = app
        // An app keeps its id for further links until it has logged in with it (SCR-071, 5)
        if (!app.linkId || world.devices.get(app.linkId)?.revoked) app.linkId = newId()
        link.deviceId = app.linkId
        app.link = link
      }
      return DONE
    },
    linkPending(app, args) {
      door(app)
      members(args, { handle })
      const link = ownLink(app, args.handle)
      if (!link.next) return { handover: null }
      link.taken = true
      return { handover: { deviceId: link.deviceId } }
    },
    linkReveal(app, args) {
      door(app)
      members(args, { handle })
      const link = ownLink(app, args.handle)
      if (!link.taken || link.revealed) throw new PortError('linkUsed')
      link.revealed = true
      return DONE
    },
    linkCollect(app, args) {
      members(args, {})
      const { link } = app
      if (!link) throw new PortError('outOfTurn')
      if (world.now >= link.expires) throw new PortError('keyNotAccepted')
      if (link.state !== 'approved') return { state: 'waiting', ...(link.revealed ? { digits: link.digits } : {}) }
      if (app.id !== link.deviceId) {
        world.signOut(app)
        app.id = link.deviceId
      }
      return { state: 'approved' }
    },
    linkApprove(app, args) {
      door(app)
      members(args, { handle, digits: matches(/^[0-9]{6}$/) })
      const known = links.get(args.handle)
      // The app compares the digits itself, before anything is sent
      if (known?.by === app && known.state === 'open' && known.revealed && world.now < known.expires && args.digits !== known.digits) {
        if (--known.tries === 0) known.state = 'ended'
        throw new PortError('wrongDigits', { triesLeft: known.tries })
      }
      if (!world.fromLogin(app)) throw new PortError('forbidden')
      const link = ownLink(app, args.handle)
      if (!link.revealed) throw new PortError('linkUsed')
      needsEdge()
      const again = world.devices.get(link.deviceId)
      if (again?.revoked) throw new PortError('deviceExists')
      if (!again && listed().length >= LIMITS.devices) throw new PortError('tooManyDevices')
      link.state = 'approved'
      if (!again) add({}, link.deviceId)
      return DONE
    },

    // --- Recovery

    recoveryWrap(app, args) {
      members(args, { sheet: text(1), words })
      if (!Object.values(SHEETS).includes(args.sheet)) throw new PortError('wrongText')
      if (!PHRASES.some(p => same(p, args.words))) throw new PortError('wrongWords')
      if (args.sheet === SHEETS.server) throw new PortError('serverMismatch')
      if (args.sheet !== SHEETS.own || !same(args.words, world.words) || world.state === 'invited') throw new PortError('keyNotAccepted')
      app.recovery = { version: world.listVersion, done: null }
      return { devices: listed().map(({ id, created, kind }) => ({ id, added: created, kind })) }
    },
    recoveryDevice(app, args) {
      members(args, { password, revoke: list(hexId, 0, LIMITS.devices) })
      if (new Set(args.revoke).size !== args.revoke.length) throw new PortError('notRequest')
      const { recovery } = app
      if (!recovery) throw new PortError('outOfTurn')
      if (recovery.done && recovery.done.password === args.password && same(recovery.done.revoke, args.revoke)) return recovery.done.answer
      if (world.state === 'suspended') throw new PortError('accountSuspended')
      needsEdge()
      if (recovery.version !== world.listVersion) throw new PortError('stateMismatch')
      const ids = listed().map(d => d.id)
      // The web device and every browser always go (SCR-071, 6)
      const all = [...new Set([...args.revoke, ...listed().filter(d => d.kind !== 1).map(d => d.id)])]
      const leaving = hasRoom(all) ? all.length : 0
      if (!args.revoke.every(id => ids.includes(id))) throw new PortError('notRequest')
      if (ids.length - leaving >= LIMITS.devices) throw new PortError('tooManyDevices')
      world.password = args.password
      for (const other of world.apps) world.signOut(other)
      const answer = { done: true, notRecorded: revokeAll(all) }
      add(app, newId())
      recovery.done = { password: args.password, revoke: [...args.revoke], answer }
      return answer
    },
  }

  return {
    functions,
    /** The server alone revokes: no app signs a list, so the list does not have it. */
    revoke(id) {
      const { revoked, kind } = world.devices.get(id)
      if (revoked) return
      for (const one of reach([id])) if (one === id || kind !== 1 || world.devices.get(one).kind === 3) block(one, 'notSigned')
    },
    list: { listed, add, reach, revokeAll, hasRoom, needsEdge, newId, draw, base64url },
    controls: {
      /** The text of the invite, the example of SCR-101. It is used already unless `createFake({ invited: true })` made the fake. */
      invite: `inkfoldmail://enrol?v=1&h=${HOST}&port=${PORT}&mode=tailnet&spki=${SPKI}&iid=${IID}&inst=${INSTALL}&acc=${ACC}&ck=${ROSTER}&s=${INVITE_SECRET}`,
      /** The account's recovery sheet, and those of another account and another server. */
      sheet: SHEETS.own,
      otherSheets: { account: SHEETS.account, server: SHEETS.server },
      /** Fills the signed list of devices, so that it can record only this many more revoked ones. */
      fillDeviceList(room = 0) { roomInList = room },
      withdrawInvite() { invite.withdrawn = true },
    },
  }
}
