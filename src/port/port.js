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
 * `ui-endpoints.md` 9; SCR-061; SCR-070; SCR-071; SCR-101).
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
})

/**
 * Why a call was refused. A name that a screen does not know counts as `serverFail`.
 *
 * Nobody knows whether it happened:
 * - `notKnown`: no answer, or the server answered 500. The call may have run. Never show it as "failed".
 *
 * From the server, for the whole call:
 * - `signedOut`: ask for the password (the server's `invalid_token`, after the refresh)
 * - `keyNotAccepted`: the server does not accept the key of this device, invite, link or recovery (`invalid_dpop_proof`).
 *   It never says why: unknown, expired, withdrawn and revoked look the same
 * - `deviceRevoked` (keep the keys), `accountSuspended`, `forbidden`, `passwordLoginNeeded`, `loginFailed`
 * - `inviteUsed`, `linkUsed`, `deviceExists`, `tooManyDevices`, `edgeUnreachable`
 * - `limit` (with `limit`), `rateLimit` (with `retryAfter`, in seconds), `notFound`, `serverUnavailable`
 * - `notRequest`, `invalidArguments`: a bug in the caller, for the server's paths and for its methods
 * - `requestTooLarge`, `stateMismatch`, `cannotCalculateChanges`, `unknownMethod`, `serverFail`
 *
 * From the client's own checks; nothing was sent, or nothing was believed:
 * - `wrongPassword`, `wrongWords`, `wrongDigits` (with `triesLeft`), `wrongText` (no invite or link)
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
 *   Each letter has its own answer, in `created` or `notCreated`. `id` is from `newSubmissionId()`. After `notKnown` repeat the same call with the same `id`
 * @property {(a: {ids: string[]|null}) => Promise<{list: Submission[], notFound: string[]}>} emailSubmissionGet
 *
 * @property {(a: {ids: string[]|null}) => Promise<{list: Device[], notFound: string[]}>} deviceGet
 * @property {(a: {update: Record<string, {name: string|null}>}) => Promise<SetAnswer>} deviceSet
 * @property {(a: {ids: string[]}) => Promise<{revoked: string[], notRecorded: string[], notRevoked: Record<string, SetError>}>} deviceRevoke
 *   1 to 16 ids. `notRecorded`: blocked at the server, but the member's signed list of devices is full and could not record it. Say so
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
 *   `notRecorded` as in `deviceRevoke`. Ends every login of the account. Then `login`. `stateMismatch`: begin again with `recoveryWrap`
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
]

/**
 * Makes the port over a core. It has the functions above and nothing else of the core.
 * @param {Port} core
 * @returns {Readonly<Port>}
 */
export function makePort(core) {
  const missing = FUNCTIONS.filter(name => typeof core[name] !== 'function')
  if (missing.length) throw new TypeError(`the core lacks ${missing.join(', ')}`)
  return Object.freeze(Object.fromEntries(FUNCTIONS.map(name => [name, core[name]])))
}
