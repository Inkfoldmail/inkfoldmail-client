/**
 * The port: the one file that screens call.
 *
 * It sits above the cryptography. It gives out letters that are already opened and takes letters that are not sealed yet.
 * Proofs, nonces, tokens, keys and ciphertext are below it, and so is `accountId`: one port belongs to one account.
 * Behind it is the fake (`src/fake/`) or, later, the real core. A screen never knows which.
 *
 * Names are the server's where a call matches one: `Mailbox/get` is `mailboxGet`, `/link/create` is `linkCreate`.
 * A pair of server calls that only makes one password exchange (`…/start` and `…/finish`) is one function.
 * Every text is plain text and the sender's or the server's word: show it as text, never through `innerHTML`. The one exception is
 * `LetterBody.html`, which is HTML and belongs in a sandbox.
 * Every function takes one object, is async, and never resolves to `undefined`. It throws a `PortError` when it is refused.
 * An unknown member in the object is refused.
 */

/**
 * Limits that a screen has to know before it has asked the server. Where `sessionGet` gives a limit too, that one wins (
 * `ui-endpoints.md` 9; SCR-061; SCR-070; SCR-071; SCR-082; SCR-101).
 */
export const LIMITS = Object.freeze({
  requestBytes: 1_048_576,
  uploadBytes: 75_497_472,
  entries: 256,
  changes: 4_096,
  mailboxes: 256,
  nameBytes: 1_024,
  devices: 16,
  openLinks: 4,
  digitTries: 3,
  linkSeconds: 900,
  inviteSeconds: 86_400,
  loginSeconds: 900,
  holdSeconds: 604_800,
  recipients: 100,
  waitingSubmissions: 2_000,
  words: 24,
  webWords: 12,
  webPasswordChars: 12,
  webSessions: 4,
  webRequestSeconds: 300,
  webIdleSeconds: 1_800,
  webSessionSeconds: 43_200,
  webRememberSeconds: 2_592_000,
  threadLetters: 1_024,
})

/**
 * Why a call was refused. A name that a screen does not know counts as `serverFail`.
 *
 * Nobody knows whether it happened:
 * - `notKnown`: no answer, or the server answered 500. The call may have run. Never show it as "failed".
 *
 * From the server, for the whole call:
 * - `signedOut`: ask for the password (the server's `invalid_token`, after the refresh)
 * - `keyNotAccepted`: the server does not accept the key of this device, invite, link, recovery or web login (`invalid_dpop_proof`).
 *   It never says why: unknown, expired, withdrawn and revoked look the same
 * - `deviceRevoked` (keep the keys), `accountSuspended`, `forbidden`, `passwordLoginNeeded`, `loginFailed`
 * - `inviteUsed`, `linkUsed`, `deviceExists`, `tooManyDevices`, `edgeUnreachable`
 * - `limit` (with `limit`), `rateLimit` (with `retryAfter`, in seconds), `notFound`, `serverUnavailable`
 * - `notRequest`, `invalidArguments`: a bug in the caller, for the server's paths and for its methods
 * - `requestTooLarge`, `stateMismatch`, `cannotCalculateChanges`, `unknownMethod`, `serverFail`
 *
 * From the client's own checks; nothing was sent, or nothing was believed:
 * - `wrongPassword`, `wrongWords`, `wrongDigits` (with `triesLeft`), `wrongText` (no invite, link or picture)
 * - `wrongPicture`: the picture is not the one of the page that waits. Nothing was handed over
 * - `keysChanged`: only on a page, and there on any call but `webBrowser` and `webLogin`, as `signedOut` can be. The member's reading keys
 *   are new. "Your keys have changed. Confirm this browser once more": begin again with `webLogin`
 * - `weakPassword`: a password that opens the web page needs at least 12 characters and is not a common one. Until ruled: the name, and
 *   which calls say it
 * - `serverMismatch`: the server is not the one in the invite, link or sheet. There is no "continue anyway"
 * - `notChecked`: the letter has not passed its check
 * - `outOfTurn`: an earlier step is missing
 */
export class PortError extends Error {
  /**
   * @param {string} type
   * @param {{limit?: string, retryAfter?: number, triesLeft?: number}} [details]
   */
  constructor(type, details = {}) {
    super(type)
    this.name = 'PortError'
    this.type = type
    Object.assign(this, details)
  }
}

/**
 * Draws the id of a submission: 16 random bytes as 32 hexadecimal digits. A screen never makes one itself.
 * Keep it with the letter: after `notKnown` the same letter goes out again under the same id.
 * @returns {string}
 */
export const newSubmissionId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('')

/**
 * @typedef {{done: true}} Done The server answered with success and no content.
 * @typedef {{name: string, address: string}} Person
 * @typedef {{type: string, properties?: string[], existingId?: string, limit?: string}} SetError Why one entry failed. For a letter
 *   that goes out: `alreadyExists` (it is there, with `existingId`), `limit` (`maxSizeUpload`), `cannotSendYet` (there is no key to seal
 *   it with), `storageFull`, `tooManyWaiting` (2,000 wait already), `invalidProperties`. The server says `overQuota` for both of the
 *   full ones; the core tells them apart. For a mailbox `overQuota` means that there are 256
 * @typedef {'inbox'|'junk'|'sent'|'drafts'|'trash'|'archive'} Role
 * @typedef {'$seen'|'$flagged'|'$answered'|'$forwarded'|'$draft'} Keyword
 */

/**
 * @typedef {object} Mailbox A folder or a label.
 * @property {string} id
 * @property {Role|null} role
 * @property {string} name opened; the server has `encName`
 * @property {string|null} parentId
 * @property {number} sort lower comes first, equal ones by `id`
 */

/**
 * @typedef {object} Letter One row of a list. Every text in it is a claim until `check` is `checked`.
 * @property {string} id
 * @property {Record<string, true>} mailboxIds
 * @property {Partial<Record<Keyword, true>>} keywords
 * @property {number} receivedHour whole hours since 1970. The server promises no order within one hour
 * @property {number} sizeBucket 0 to 7
 * @property {string|null} threadId the conversation, an opaque text for `threadGet`. `null`: no device has worked it out yet, so the
 *   letter is a conversation of its own
 * @property {1|2|3} stage how far this device got: 1 list, 2 body here, 3 opened (`ui-endpoints.md` 10.7)
 * @property {'notChecked'|'checked'|'notVerified'|'failed'} check `failed`: keep the letter, say so; all texts are `null`.
 *   `notVerified`: opened, but the seal proves nothing. The limits of stage 1 stay
 * @property {Person|null} from
 * @property {Person[]|null} to
 * @property {Person[]|null} cc
 * @property {string|null} subject
 * @property {number|null} date the sender's claim, seconds since 1970. Not the time of arrival
 * @property {string|null} snippet
 * @property {string[]|null} attachmentNames
 * @property {boolean|null} spam before the check it may add a warning and never remove one
 */

/**
 * @typedef {object} LetterBody
 * @property {string|null} text `null` until stage 3
 * @property {string|null} html show it only in a sandbox
 * @property {{id: string, name: string, type: string, size: number}[]|null} attachments `name` and `type` are the sender's claims
 * @property {{spf: string, dkim: string, dmarc: string, tls: string}|null} auth the edge's statement; only when `checked`
 */

/**
 * @typedef {object} Outgoing A letter that is not sealed yet.
 * @property {Person[]} to
 * @property {Person[]} [cc]
 * @property {Person[]} [bcc]
 * @property {string} subject
 * @property {string} text
 * @property {string|null} [html]
 * @property {{name: string, type: string, bytes: Uint8Array}[]} [attachments]
 */

/**
 * @typedef {object} Submission
 * @property {string} id
 * @property {number} recipientCount with the member's own copy
 * @property {number|null} holdUntil
 * @property {'held'|'queued'|'sending'|'delivered'|'failed'|'canceled'|'unknown'} state `sending` and `unknown` are never "not sent"
 * @property {'keyExpired'|'refused'|'undelivered'|null} failure
 * @property {number} updated
 * @property {Outgoing|null} letter this device's own copy; `null` on another device, which then cannot send it again
 */

/**
 * @typedef {object} Device
 * @property {string} id
 * @property {string|null} name opened; the server has `encName`
 * @property {number} created
 * @property {boolean} revoked the server's word
 * @property {'listFull'|'notSigned'|null} notRecorded revoked at the server, and the member's signed list of devices still has it.
 *   `listFull`: the list had no room; tell the member. `notSigned`: the server revoked it by itself, and no app has signed a new list
 *   yet; do not say that the list is full. Every device sees it. Until ruled: who signs the list then
 * @property {1|2|3} kind 1 an app, 2 the web device, 3 a remembered browser
 * @property {boolean} current whether it is the device that asks
 */

/**
 * @typedef {{oldState: string, newState: string, hasMoreChanges: boolean, created: string[], updated: string[], destroyed: string[]}} Changes
 */

/**
 * The answer to a `…Set`. Entries succeed or fail one by one, so read the `not…` maps. It has the members of the arguments that the call
 * knows, empty where nothing happened, and `oldState` and `newState` for mailboxes and letters only.
 * @typedef {object} SetAnswer
 * @property {string} [oldState]
 * @property {string} [newState]
 * @property {Record<string, object>} [created] by the caller's key: `id` and what the server set
 * @property {Record<string, SetError>} [notCreated]
 * @property {Record<string, null>} updated
 * @property {Record<string, SetError>} notUpdated
 * @property {string[]} [destroyed]
 * @property {Record<string, SetError>} [notDestroyed]
 */

/**
 * @typedef {object} Session What a screen draws. The rest of the server's Session object stays below the port.
 * @property {string} name
 * @property {string} address
 * @property {{uploadBytes: number, entries: number, holdSeconds: number}} limits the server's, so they win over `LIMITS`
 * @property {{sending: boolean, news: boolean, web: boolean, administration: boolean}} capabilities what this server has. Hide the screens
 *   of a `false`. `web`: it has a name for the page in the browser. Until ruled: how a client learns that, and the page's address
 */

/**
 * @typedef {object} Port
 *
 * @property {() => Promise<Session>} sessionGet
 * @property {(a: {password: string}) => Promise<Done>} login
 * @property {(a: {newPassword: string}) => Promise<Done>} passwordSet needs a login of the last 15 minutes: `passwordLoginNeeded`
 * @property {() => Promise<Done>} logout after any error the logout has not happened, or is not known: try again
 *
 * @property {(a: {ids: string[]|null}) => Promise<{state: string, list: Mailbox[], notFound: string[]}>} mailboxGet
 * @property {(a: {sinceState: string, maxChanges?: number|null}) => Promise<Changes>} mailboxChanges
 * @property {(a: {ifInState?: string|null, create?: Record<string, {name: string, role?: Role|null, parentId?: string|null, sort?: number}>,
 *   update?: Record<string, {name?: string, parentId?: string|null, sort?: number}>, destroy?: string[]}) => Promise<SetAnswer>} mailboxSet
 *
 * @property {(a: {filter?: {inMailbox?: string, hasKeyword?: Keyword, notKeyword?: Keyword, afterHour?: number, beforeHour?: number}|null,
 *   sort?: [{property: 'receivedHour', isAscending: boolean}]|null, position?: number, limit?: number|null, calculateTotal?: boolean})
 *   => Promise<{queryState: string, canCalculateChanges: false, position: number, ids: string[], total?: number, limit?: number}>} encryptedEmailQuery
 * @property {(a: {ids: string[]}) => Promise<{state: string, list: Letter[], notFound: string[]}>} encryptedEmailGet
 * @property {(a: {sinceState: string, maxChanges?: number|null}) => Promise<Changes>} encryptedEmailChanges
 * @property {(a: {ifInState?: string|null, update?: Record<string, Record<string, true|null>>, destroy?: string[]}) => Promise<SetAnswer>} encryptedEmailSet
 *   patch keys: `keywords/<keyword>` and `mailboxIds/<id>`. Every destroy is `forbidden` for now
 * @property {(a: {id: string}) => Promise<Letter & LetterBody>} letterOpen downloads the body, checks it and opens it
 * @property {(a: {id: string, attachmentId: string}) => Promise<Uint8Array>} attachmentGet only of a letter that is `checked`
 *
 * @property {(a: {create?: Record<string, {id: string, letter: Outgoing, holdUntil?: number|null}>,
 *   update?: Record<string, {state: 'canceled'}>}) => Promise<SetAnswer>} emailSubmissionSet seals, uploads and submits.
 *   Each letter has its own answer, in `created` or `notCreated`; a letter with more than 100 recipients, or none, refuses
 *   the whole call. `id` is from `newSubmissionId()`. After `notKnown` repeat the same call with the same `id`
 * @property {(a: {ids: string[]|null}) => Promise<{list: Submission[], notFound: string[]}>} emailSubmissionGet
 *
 * @property {(a: {ids: string[]|null}) => Promise<{list: Device[], notFound: string[]}>} deviceGet
 * @property {(a: {update: Record<string, {name: string|null}>}) => Promise<SetAnswer>} deviceSet
 * @property {(a: {ids: string[]}) => Promise<{revoked: string[], notRecorded: string[], notRevoked: Record<string, SetError>}>} deviceRevoke
 *   1 to 16 ids. With an app go all remembered browsers and the web device, which
 *   stand in the answer too; the web words are void. A new web device takes the old one's place, and web access stays on. Until ruled.
 *   `notRecorded`: blocked at the server, but the member's signed list of devices is full and could not record it. Say so
 *
 * @property {(a: {ids: string[]|null}) => Promise<{list: {id: 'singleton', used: number, hardLimit: number}[], notFound: string[]}>} quotaGet
 *   "Storage used", in bytes. Sizes are rounded up for privacy, so never show a sum of letter sizes beside it
 * @property {(a: {ids: string[]}) => Promise<{list: {id: string, emailIds: string[]}[], notFound: string[]}>} threadGet by `threadId`.
 *   Oldest letter first, at most the newest 1,024. It has no state: ask again when letters changed
 *
 * @property {(a: {dataTypes: string[]|null, onChange: (changed: {Mailbox?: string, EncryptedEmail?: string}) => void,
 *   onClose?: (e: {code: number}) => void}) => Promise<{close: () => void}>} newsOpen
 *   gives the current states at once and again after each change. A second one of this device ends the first
 *
 * @property {(a: {invite: string}) => Promise<{name: string, address: string}>} enrolInvite
 *   reads an invite and checks the server against it. Never store or log `invite`: it holds a secret
 * @property {() => Promise<{words: string[], sheet: string}>} enrolWords makes new words. Nothing is sent. Never store or log them.
 *   `sheet` is the recovery sheet as one opaque text: show it with the words, read nothing out of it. The words alone recover nothing
 * @property {(a: {words: string[], password: string}) => Promise<Done>} enrolAccount `words` as the member typed them in again.
 *   After `notKnown` repeat the same call
 * @property {() => Promise<Done>} enrolActivate then `login`
 *
 * @property {() => Promise<{handle: string, link: string, expires: number}>} linkCreate old device. `link` is the text of the QR code.
 *   Never store or log it: it holds a secret. `handle` only names the link in the calls below; its text means nothing
 * @property {(a: {link: string}) => Promise<Done>} linkDevice new device. Never store or log `link`
 * @property {(a: {handle: string}) => Promise<{handover: {deviceId: string}|null}>} linkPending old device; `null`: nobody has come yet
 * @property {(a: {handle: string}) => Promise<Done>} linkReveal old device, once. If its answer is lost, make a new link
 * @property {() => Promise<{state: 'waiting', digits?: string}|{state: 'approved'}>} linkCollect new device, every 2 s. Then `login`.
 *   Never store or log `digits`. It is not told when wrong tries end the link: it hears `waiting` until the link's time is up
 * @property {(a: {handle: string, digits: string}) => Promise<Done>} linkApprove old device, with the six digits that the member
 *   typed; never store or log them. Needs a login of the last 15 minutes: `forbidden`
 *
 * @property {(a: {sheet: string, words: string[]}) => Promise<{devices: {id: string, added: number, kind: 1|2|3}[]}>} recoveryWrap
 *   `sheet` as `enrolWords` gave it, unchanged. How it gets into a new phone is not designed yet
 * @property {(a: {password: string, revoke: string[]}) => Promise<{done: true, notRecorded: string[]}>} recoveryDevice 0 to 16 ids.
 *   `notRecorded` as in `deviceRevoke`. Ends every login of the account. Then `login`. `stateMismatch`: begin again with `recoveryWrap`.
 *   The web device and every browser are always revoked too, whether `revoke` names them or not, and web access is off afterwards
 *
 * Mail in the browser. The port of a page lacks every function of an app (`APP_ONLY`).
 * @property {() => Promise<{canRemember: boolean, known: boolean}>} webBrowser page. Nothing is sent. `canRemember` false: offer only
 *   "forget me". `known`: this browser has an entry from an earlier login. After `signedOut` it tells "you were signed out" from
 *   "this browser does not know you"
 * @property {(a: {login: string, password: string, remember: boolean, way: 'device'|'words'}) => Promise<{picture: string|null}>} webLogin
 *   page. `picture` is the text of the QR code, also to copy; `null` with web words. Never store or log it. It serves for 5 minutes, and
 *   a newer login of the account ends it. `loginFailed` never says why: name, password, or web access is off
 * @property {(a?: {words?: string[]}) => Promise<{state: 'waiting'}|{state: 'signedIn', remembered: boolean}>} webCollect page, every 2 s.
 *   With web words once, and with the twelve words; never store or log them. `remembered` is what the app allowed.
 *   `keyNotAccepted`: refused, replaced by a newer login, or out of time. Show one sentence, "start again", and branch no finer. Until ruled
 * @property {() => Promise<{list: {id: string, begun: number, used: number, remembered: boolean, resting: boolean,
 *   forWords: boolean, current: boolean}[]}>} webSessions
 *   page and app. The remembered browsers and the open sessions that forget. A resting one is signed out and still a trusted device: a
 *   computer that is lost, sold or given away has to be revoked with `deviceRevoke`.
 *   `forWords`: the browser made ahead for the web words. Say before it is revoked that the words become void with it; ending it leaves them
 * @property {(a: {ids: string[]}) => Promise<Done>} webEnd page and app. 1 to 16 ids. A session that forgets is gone, a remembered browser
 *   rests. Other ids are passed over
 * @property {() => Promise<{on: boolean}>} webAccess app
 * @property {(a: {on: boolean}) => Promise<{done: true, notRecorded: string[]}>} webAccessSet app. Until ruled: on
 *   needs a login of the last 15 minutes, `forbidden`; off needs none. `notFound`: the server has no web name. Show the
 *   warning of SCR-082, part 5, before it is switched on. Off revokes every browser and voids the web words. `notRecorded` as in `deviceRevoke`
 * @property {() => Promise<{words: string[], notRecorded: string[]}>} webWordsMake app. Twelve web words, shown once. Until
 *   ruled: needs a login of the last 15 minutes, `forbidden`; `notFound` if web access is off. Never store or log
 *   them. The old ones and the browser that used them are void
 * @property {(a: {picture: string}) => Promise<{remember: boolean, known: boolean, time: number}>} webRequest app: reads the page's picture,
 *   only in its own screen "Log in on the web", and compares it with the login that waits. `known`: the browser is among the devices already.
 *   `notFound`, here and in the two calls below: show one sentence, "no login waits; start again on the page", and branch no finer. Until ruled
 * @property {(a: {remember: boolean}) => Promise<Done>} webApprove app, after `webRequest`. `false` turns "stay signed in" into "only this
 *   once"; never the other way. Until ruled: a browser that is new in the list needs a login of the last 15 minutes, `forbidden`; no other does
 * @property {() => Promise<Done>} webRefuse app, after `webRequest`
 */

const FUNCTIONS = [
  'sessionGet', 'login', 'passwordSet', 'logout',
  'mailboxGet', 'mailboxChanges', 'mailboxSet',
  'encryptedEmailQuery', 'encryptedEmailGet', 'encryptedEmailChanges', 'encryptedEmailSet', 'letterOpen', 'attachmentGet',
  'emailSubmissionSet', 'emailSubmissionGet',
  'deviceGet', 'deviceSet', 'deviceRevoke',
  'newsOpen',
  'enrolInvite', 'enrolWords', 'enrolAccount', 'enrolActivate',
  'linkCreate', 'linkDevice', 'linkPending', 'linkReveal', 'linkCollect', 'linkApprove',
  'recoveryWrap', 'recoveryDevice',
  'quotaGet', 'threadGet',
  'webBrowser', 'webLogin', 'webCollect', 'webSessions', 'webEnd',
  'webAccess', 'webAccessSet', 'webWordsMake', 'webRequest', 'webApprove', 'webRefuse',
]

/** What belongs to an app. The port of a page does not have these, so that no screen there can ask for the 24 words (SCR-082, 1.2). */
export const APP_ONLY = Object.freeze([
  'login', 'passwordSet', 'deviceSet', 'deviceRevoke',
  'enrolInvite', 'enrolWords', 'enrolAccount', 'enrolActivate',
  'linkCreate', 'linkDevice', 'linkPending', 'linkReveal', 'linkCollect', 'linkApprove',
  'recoveryWrap', 'recoveryDevice',
  'webAccess', 'webAccessSet', 'webWordsMake', 'webRequest', 'webApprove', 'webRefuse',
])

/**
 * Makes the port over a core. It has the functions above and nothing else of the core.
 * @param {Port} core
 * @param {{page?: boolean}} [options] `page`: the port of a page in the browser, without `APP_ONLY`
 * @returns {Readonly<Port>}
 */
export function makePort(core, { page = false } = {}) {
  const names = page ? FUNCTIONS.filter(name => !APP_ONLY.includes(name)) : FUNCTIONS
  const missing = names.filter(name => typeof core[name] !== 'function')
  if (missing.length) throw new TypeError(`the core lacks ${missing.join(', ')}`)
  return Object.freeze(Object.fromEntries(names.map(name => [name, core[name]])))
}
