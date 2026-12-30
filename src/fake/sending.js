// Letters on their way out (SCR-061, 5; SCR-005, 6 to 8 for `unknown`; `ui-endpoints.md` 11).
import { LIMITS, PortError } from '../port/port.js'
import { atMostEntries, bytes, createKey, hexId, integer, list, map, matches, members, object, oneOf, orNull, text } from './strict.js'

const person = object({ name: text(0), address: v => text(3, 254)(v) && matches(/^[^\s@]+@[^\s@]+$/)(v) })
const outgoing = object(
  { to: list(person), subject: text(0), text: text(0) },
  {
    cc: list(person), bcc: list(person), html: orNull(text(0)),
    attachments: list(object({ name: text(1), type: text(1), bytes: v => v instanceof Uint8Array })),
  },
)
const submission = object({ id: hexId, letter: outgoing }, { holdUntil: orNull(integer(0)) })

/** From which state to which others the server moves a submission. The member's cancel is not here. */
const NEXT = {
  held: ['failed'], queued: ['sending', 'failed'], sending: ['delivered', 'failed', 'unknown'], unknown: ['delivered', 'failed'],
}
const WAITING = ['held', 'queued'], FINAL = ['delivered', 'failed', 'canceled']

export function sending(world, door, mail) {
  /** @type {Map<string, object>} */
  const rows = new Map()

  const recipients = ({ to, cc = [], bcc = [] }) => new Set([...to, ...cc, ...bcc, world.me].map(p => p.address.toLowerCase())).size
  // shortcut: counts the opened bytes, and sealing adds some; use the sealed size once O-23 fixes it.
  const size = ({ subject, text, html, attachments = [] }) =>
    bytes(subject) + bytes(text) + bytes(html ?? '') + attachments.reduce((sum, a) => sum + a.bytes.length, 0)

  function move(row, state, failure = null) {
    Object.assign(row, { state, failure, updated: world.now })
  }

  const functions = {
    emailSubmissionSet(app, args) {
      atMostEntries(args?.create, args?.update)
      members(args, {}, { create: map(createKey, submission), update: map(hexId, object({ state: oneOf('canceled') })) })
      const create = Object.entries(args.create ?? {}).sort()
      for (const [, { letter }] of create) {
        if (!letter.to.length && !letter.cc?.length && !letter.bcc?.length) throw new PortError('invalidArguments')
        if (recipients(letter) > LIMITS.recipients) throw new PortError('invalidArguments')
        if (size(letter) > LIMITS.uploadBytes) throw new PortError('limit', { limit: 'maxSizeUpload' })
      }
      if (create.length && !world.canSeal) throw new PortError('cannotSendYet')
      const answer = { created: {}, notCreated: {}, updated: {}, notUpdated: {} }
      for (const [key, { id, letter, holdUntil = null }] of create) {
        const error = rows.has(id) ? { type: 'alreadyExists', existingId: id }
          : [...rows.values()].filter(r => WAITING.includes(r.state)).length >= LIMITS.waitingSubmissions ? { type: 'overQuota' }
            : holdUntil > world.now + LIMITS.holdSeconds ? { type: 'invalidProperties', properties: ['holdUntil'] } : null
        if (error) { answer.notCreated[key] = error; continue }
        const row = { id, recipientCount: recipients(letter), holdUntil, order: rows.size }
        move(row, holdUntil > world.now ? 'held' : 'queued')
        rows.set(id, row)
        app.sent.set(id, structuredClone(letter))
        answer.created[key] = { id, state: row.state, failure: null, updated: row.updated }
      }
      for (const id of Object.keys(args.update ?? {}).sort()) {
        const row = rows.get(id)
        if (!row) answer.notUpdated[id] = { type: 'notFound' }
        else if (WAITING.includes(row.state)) { move(row, 'canceled'); answer.updated[id] = null }
        else if (row.state === 'canceled') answer.updated[id] = null
        else answer.notUpdated[id] = { type: 'cannotUnsend' }
      }
      return answer
    },

    emailSubmissionGet(app, args) {
      atMostEntries(args?.ids)
      members(args, { ids: orNull(list(hexId)) })
      const ids = args.ids ? [...new Set(args.ids)] : [...rows.values()].filter(r => !FINAL.includes(r.state))
        .sort((a, b) => b.updated - a.updated || b.order - a.order).slice(0, LIMITS.entries).map(r => r.id).sort()
      return {
        list: ids.filter(id => rows.has(id)).map(id => {
          const { recipientCount, holdUntil, state, failure, updated } = rows.get(id)
          return { id, recipientCount, holdUntil, state, failure, updated, letter: app.sent.get(id) ?? null }
        }),
        notFound: ids.filter(id => !rows.has(id)),
      }
    },
  }

  /** The letter as any app has it that sent it. */
  const letterOf = id => world.apps.map(app => app.sent.get(id)).find(Boolean)

  return {
    functions,
    /** Lets go of what was held until now. */
    release() {
      for (const row of rows.values()) if (row.state === 'held' && row.holdUntil <= world.now) move(row, 'queued')
    },
    controls: {
      /** Whether there is a key to seal a letter with. Without one a send is `cannotSendYet`. */
      canSeal(on) { world.canSeal = on },
      /**
       * The server moves a submission on. Nothing leaves `queued` by itself.
       * `delivered` brings the member's own copy to the inbox, `undelivered` a returned mail.
       * @param {string} id
       * @param {'sending'|'delivered'|'failed'|'unknown'} state
       * @param {'keyExpired'|'refused'|'undelivered'} [failure] with `failed`
       */
      settle(id, state, failure) {
        const row = rows.get(id)
        if (!row) throw new TypeError(`no submission ${id}`)
        if (!NEXT[row.state]?.includes(state)) throw new TypeError(`${row.state} does not become ${state}`)
        const allowed = WAITING.includes(row.state) ? ['keyExpired'] : ['keyExpired', 'refused', 'undelivered']
        if (state === 'failed' ? !allowed.includes(failure) : failure) throw new TypeError(`wrong failure for ${row.state}`)
        move(row, state, failure ?? null)
        const { to, cc = [], bcc = [], subject, text, html = null, attachments = [] } = letterOf(id)
        if (state === 'delivered') mail.controls.deliver({ from: world.me, to, cc, subject, text, html, attachments })
        if (failure === 'undelivered') {
          mail.controls.deliver({
            from: { name: 'Mail delivery', address: 'postmaster@example.org' }, subject: 'Not delivered: ' + subject,
            text: 'This letter did not reach:\n' + [...to, ...cc, ...bcc].map(p => p.address).join('\n'),
          })
        }
      },
    },
  }
}
