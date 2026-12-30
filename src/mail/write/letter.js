// What a letter on its way is made of and says: its people, its formatting, the words for its state. No window and no port here.
import { LIMITS } from '../../port/port.js'
import { html } from '../../ui/html.js'
import { visible } from '../../ui/parts.js'

const unique = people => [...new Map(people.map(p => [p.address.toLowerCase(), p])).values()]

/** Reads a field with addresses, separated by commas. `names` knows the people by address. */
export const people = (text = '', names = new Map()) => unique(text.split(',').map(a => a.trim()).filter(Boolean)
  .map(address => ({ name: names.get(address.toLowerCase()) ?? '', address })))

/** Why this letter cannot go out, or an empty text. The member's own copy takes one of the 100 places. */
export function trouble({ to, cc = [], bcc = [] }, me) {
  const all = [...to, ...cc, ...bcc]
  if (!all.length) return 'Write to at least one person. Nothing was sent.'
  if (unique([...all, me]).length > LIMITS.recipients) return `A letter can go to ${LIMITS.recipients} addresses, your own copy included. Nothing was sent.`
  return ''
}

const MARKS = /\*\*([^*\n]+)\*\*|__([^_\n]+)__|\*([^*\n]+)\*|~~([^~\n]+)~~/g
const TAGS = [t => html`<strong>${t}</strong>`, t => html`<u>${t}</u>`, t => html`<em>${t}</em>`, t => html`<s>${t}</s>`]

/** The text with its marks as markup: `**bold**`, `__underlined__`, `*italic*` and `~~struck~~`. */
export function rich(text) {
  const out = []
  let at = 0
  for (const m of text.matchAll(MARKS)) {
    const kind = m.slice(1).findIndex(t => t !== undefined)
    out.push(text.slice(at, m.index), TAGS[kind](rich(m[kind + 1])))
    at = m.index + m[0].length
  }
  return [...out, text.slice(at)]
}

/** The letter for the port. Its text stays as it was typed; there is HTML only if something is formatted. */
export function letterOf({ to, cc, bcc, subject, body, files = [] }, names) {
  return {
    to: people(to, names), cc: people(cc, names), bcc: people(bcc, names), subject, text: body,
    html: rich(body).length > 1 ? String(html`${body.split('\n').map(line => html`${rich(line)}<br>`)}`) : null,
    attachments: files,
  }
}

const joined = (list = []) => list.map(p => p.address).join(', ')

/** The letter for the editor. */
export const draftOf = ({ to, cc, bcc, subject, text, attachments = [] }) =>
  ({ to: joined(to), cc: joined(cc), bcc: joined(bcc), subject, body: text, files: attachments })

// A letter comes from outside: its hidden characters are seen before the member sends them on.

export const replyTo = ({ from, subject }) =>
  ({ heading: 'Reply', to: from.address, subject: /^re:/i.test(subject ?? '') ? visible(subject) : 'Re: ' + visible(subject) })

export const forwardOf = ({ from, subject, text }, files) => ({
  subject: 'Fwd: ' + visible(subject),
  body: `\n\nForwarded message from ${visible(from?.name || from?.address) || 'an unknown sender'}\n${visible(text)}`,
  files: files.map(f => ({ ...f, name: visible(f.name) })),
})

/** The words for a state, short for a row and long for the page. `notKnown` is ours: the answer to the hand-over was lost. */
const STATES = {
  notKnown: ['Not known yet', 'We do not know yet whether the server has this letter. We keep asking.'],
  held: ['Waiting to be sent'],
  queued: ['Waiting to be sent'],
  sending: ['Being sent', 'Being sent. We do not know yet whether it went out.'],
  delivered: ['Sent'],
  canceled: ['Canceled'],
  unknown: ['Unknown', 'Unknown: nobody can tell whether this letter went out.'],
  keyExpired: ['Not sent', 'Not sent: it waited too long.'],
  refused: ['Not sent', 'Not sent: your mail server refused it.'],
  undelivered: ['Not everyone got it', 'At least one person did not get this letter. We cannot show yet who.'],
}

export function words({ state, failure }) {
  const [short, long = short + '.'] = STATES[state === 'failed' ? failure : state] ?? STATES.unknown
  return { short, long }
}

export const canUndo = ({ state }) => state === 'held' || state === 'queued'

/** Only where the server's table allows it, only where this device still has the letter, and once. */
export const canSendAgain = ({ state, failure, letter, sentAgain }) => Boolean(letter) && !sentAgain
  && (state === 'unknown' || state === 'canceled' || state === 'failed' && ['keyExpired', 'refused'].includes(failure))

/** Why a letter was not taken. In all these cases nothing was sent. */
const REFUSALS = {
  notKnown: 'There is no connection to the server.',
  limit: 'The letter is too large. With its files it can have 72 MB.',
  cannotSendYet: 'There is no key to send with yet.',
  storageFull: 'Your storage is full.',
  tooManyWaiting: 'Too many of your letters are waiting already.',
  invalidProperties: 'The server did not accept the time. Check the clock of this device, and choose at most 7 days ahead.',
  signedOut: 'You are signed out.',
  accountSuspended: 'Your account is suspended.',
  deviceRevoked: 'This device was removed from your account.',
  rateLimit: 'That was too much at once. Try again in a while.',
  unknownMethod: 'This server cannot send mail yet.',
}
export const refusal = type => `${REFUSALS[type] ?? 'The server did not take the letter.'} Nothing was sent.`
