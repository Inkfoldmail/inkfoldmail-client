/**
 * The fake server behind the port. It runs in the page or under Node, has no cryptography and connects to nothing.
 * It refuses what the real server refuses. Its clock moves only when `advance` is called.
 */
import { LIMITS, makePort, PortError } from '../port/port.js'
import { access } from './access.js'
import { mail } from './mail.js'
import { sample } from './sample.js'
import { sending } from './sending.js'
import { bytes, members, text } from './strict.js'
import { web } from './web.js'

const ACCOUNT = '00010203-0405-0607-0809-0a0b0c0d0e0f'
const ADDRESS = 'https://vault.example.org'
const DONE = { done: true }

/** The functions that are methods of `/jmap`. All others are paths, and those refuse a wrong shape as `notRequest`. */
const METHODS = {
  mailboxGet: 'Mailbox/get', mailboxChanges: 'Mailbox/changes', mailboxSet: 'Mailbox/set',
  encryptedEmailQuery: 'EncryptedEmail/query', encryptedEmailGet: 'EncryptedEmail/get',
  encryptedEmailChanges: 'EncryptedEmail/changes', encryptedEmailSet: 'EncryptedEmail/set',
  emailSubmissionSet: 'EmailSubmission/set', emailSubmissionGet: 'EmailSubmission/get',
  deviceGet: 'Device/get', deviceSet: 'Device/set', deviceRevoke: 'Device/revoke',
  quotaGet: 'Quota/get', threadGet: 'Thread/get',
}

/**
 * @param {object} [options]
 * @param {ReturnType<typeof sample>} [options.data] the account; the prototype's sample data if it is left out
 * @param {boolean} [options.invited] begin before the account exists: `fake.port` is a new app, and `fake.invite` is unused
 */
export function createFake({ data = sample(), invited = false } = {}) {
  /** Everything that the server and the devices know. */
  const world = {
    address: ADDRESS,
    username: data.username,
    me: data.me,
    password: invited ? null : data.password,
    state: invited ? 'invited' : 'active',
    now: data.now,
    edge: true,
    canSeal: true,
    listVersion: 1,
    /** @type {Map<string, object>} registered devices by id */
    devices: new Map(invited ? [] : data.devices.map(d => [d.id, { revoked: false, ...d }])),
    /** every app that has a port, registered or not */
    apps: [],
    /** Tells a socket something after the call that caused it has resolved, as a real one does. */
    later(socket, run) {
      setTimeout(() => { if (!socket.closed) run() })
    },
    closeSocket(app, code = 1008) {
      const socket = app.socket
      app.socket = null
      if (socket?.onClose) world.later(socket, () => socket.onClose({ code }))
    },
    signOut(app) {
      app.signedIn = false
      app.loginAt = null
      world.closeSocket(app)
    },
    fromLogin: app => app.loginAt !== null && world.now - app.loginAt < LIMITS.loginSeconds,
  }
  const capabilities = world.capabilities = { sending: true, news: true, web: true, administration: false }
  let offline = false
  const plays = new Map(), cores = new WeakMap()

  /** The checks before every call of a signed-in device. */
  function door(app) {
    if (!app.signedIn) throw new PortError('signedOut')
    if (app.page) return world.web.visit(app.id)
    if (world.devices.get(app.id).revoked) throw new PortError('deviceRevoked')
    if (world.state === 'suspended') throw new PortError('accountSuspended')
    if (world.state !== 'active') throw new PortError('forbidden')
  }

  const account = {
    sessionGet(app, args) {
      door(app)
      members(args, {})
      return {
        name: world.username, address: world.me.address,
        limits: { uploadBytes: LIMITS.uploadBytes, entries: LIMITS.entries, holdSeconds: LIMITS.holdSeconds },
        capabilities,
      }
    },
    login(app, args) {
      members(args, { password: text(1) })
      const device = world.devices.get(app.id)
      if (!device || device.revoked) throw new PortError('keyNotAccepted')
      if (world.state === 'suspended') throw new PortError('accountSuspended')
      if (world.state !== 'active') throw new PortError('forbidden')
      if (args.password !== world.password) throw new PortError('wrongPassword')
      world.closeSocket(app)
      app.signedIn = true
      app.loginAt = world.now
      app.linkId = null
      parts.mail.firstLogin()
      return DONE
    },
    passwordSet(app, args) {
      door(app)
      members(args, { newPassword: text(1) })
      if (world.web.refusesPassword(args.newPassword)) throw new PortError('weakPassword')
      if (!world.fromLogin(app)) throw new PortError('passwordLoginNeeded')
      world.password = args.newPassword
      for (const other of world.apps) other.loginAt = null
      world.web.endAll()
      return DONE
    },
    logout(app, args) {
      members(args, {})
      if (!app.signedIn) return DONE
      door(app)
      if (app.page) world.web.end(app.id); else world.signOut(app)
      return DONE
    },
  }

  const parts = { mail: mail(world, door, invited ? { mailboxes: [], letters: [] } : data), access: access(world, door) }
  parts.sending = sending(world, door, parts.mail)
  world.web = web(world, door, parts.access.list)
  const functions = { ...account, ...parts.mail.functions, ...parts.sending.functions, ...parts.access.functions, ...world.web.functions }

  function answer(app, name, args) {
    try {
      world.web.listener(app, name)
      if (name === 'newsOpen' && app.signedIn && !capabilities.news) throw new PortError('notFound')
      if (METHODS[name]) {
        door(app)
        if (METHODS[name].startsWith('EmailSubmission/') && !capabilities.sending) throw new PortError('unknownMethod')
        tooLarge(METHODS[name], args)
      }
      return functions[name](app, args)
    } catch (e) {
      if (e.type === 'invalidArguments' && !METHODS[name]) throw new PortError('notRequest')
      throw e
    }
  }

  function call(app, name) {
    return async (args = {}) => {
      // Without a web name nothing answers a page at all
      if (offline || (app.page && !capabilities.web)) throw new PortError('notKnown')
      const play = plays.get(name)
      plays.delete(name)
      if (play?.type) throw new PortError(play.type, play.details)
      if (play && !play.ran) throw new PortError('notKnown')
      if (play) {
        try { answer(app, name, args) } catch { /* the caller never hears it */ }
        if (name === 'webCollect') app.signedIn = false // the tokens were in that answer
        throw new PortError('notKnown')
      }
      const result = answer(app, name, args)
      return name === 'newsOpen' ? result : structuredClone(result)
    }
  }

  function open(id, more = {}) {
    const app = {
      id, signedIn: id !== null, loginAt: null, socket: null, page: false, confirm: null,
      checks: new Map(), sent: new Map(), enrol: null, link: null, linkId: null, recovery: null, ...more,
    }
    world.apps.push(app)
    const core = Object.fromEntries(Object.keys(functions).map(name => [name, call(app, name)]))
    const port = makePort(core, { page: app.page })
    cores.set(port, core)
    return { app, port }
  }

  const first = open(invited ? null : data.devices[0].id)
  const plan = (name, play) => {
    if (!Object.hasOwn(functions, name)) throw new TypeError(`the port has no ${name}`)
    plays.set(name, play)
  }

  return {
    /** The port of the member's own device. */
    port: first.port,
    /** Another device: a listed one that is signed in, or without an id a new app that no account knows. */
    device: (id = null) => {
      if (id !== null && !world.devices.has(id)) throw new TypeError('no such device')
      return open(id).port
    },
    /**
     * A page in a browser that is new, or with an id the page of a remembered one: a reload, or another tab.
     * @param {string|null} [id]
     * @param {{canRemember?: boolean}} [options] whether the browser can store anything
     */
    browser: (id = null, { canRemember = true } = {}) =>
      open(id, { page: true, signedIn: id !== null && world.web.open(id), canRemember, entry: id, request: null }).port,
    /** What a port was made from. For the test that the server, too, refuses a page what its port leaves out. */
    behind: port => cores.get(port),
    get now() { return world.now },
    get password() { return world.password },
    /** The account's 24 recovery words. */
    get words() { return [...world.words] },
    ...parts.access.controls,
    ...parts.mail.controls,
    ...parts.sending.controls,

    /** Moves the clock, in seconds. */
    advance(seconds) {
      world.now += seconds
      parts.sending.release()
      world.web.expire()
    },
    /** No connection: every call is `notKnown` and did not run, and open sockets break. */
    offline(on) {
      offline = on
      if (on) for (const app of world.apps) world.closeSocket(app, 1006)
    },
    suspend(on) {
      if (world.state === 'invited') throw new TypeError('there is no account yet')
      world.state = on ? 'suspended' : 'active'
      if (on) world.web.endAll()
    },
    /** Whether the vault knows the edge's authority (`edgeUnreachable`). */
    edge(known) { world.edge = known },
    /** What this server has or lacks: `sending`, `news`, `web`, `administration`. */
    capability(name, on) {
      if (!Object.hasOwn(capabilities, name)) throw new TypeError(`no capability ${name}`)
      capabilities[name] = on
    },
    /** The member's reading keys are new: every call of a page that is signed in is `keysChanged` until its next `webLogin`. */
    changeKeys() { world.web.changeKeys() },
    /** The server revokes a device, as an administrator or a reused token would. The first one if no id is given. */
    revoke(id = first.app.id) { parts.access.revoke(id) },
    /** The next call of this function is refused with this error. Nothing runs. */
    refuse: (name, type, details = {}) => plan(name, { type, details }),
    /** The answer to the next call of this function is lost, after the call ran or before. */
    loseAnswer: (name, { ran }) => plan(name, { ran }),
  }
}

/** A request to `/jmap` has at most 1,048,576 bytes. A letter goes by upload and is not counted here. */
function tooLarge(method, args) {
  const withoutLetters = (key, value) => key === 'letter' ? undefined : value
  const request = { using: ['urn:x-inkfoldmail:crypto'], methodCalls: [[method, { accountId: ACCOUNT, ...args }, 'c0']] }
  if (bytes(JSON.stringify(request, withoutLetters)) > LIMITS.requestBytes) throw new PortError('limit', { limit: 'maxSizeRequest' })
}
