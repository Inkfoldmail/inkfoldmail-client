// The letters that this device handed over, and its drafts. No window here; the screen shows what this knows.
import { LIMITS, newSubmissionId } from '../../port/port.js'
import { canSendAgain, draftOf, trouble } from './letter.js'

const FINAL = ['delivered', 'failed', 'canceled']
/** Any other error than a refusal of the port may have come after the call ran. */
const lost = error => error.name !== 'PortError' || error.type === 'notKnown'
const now = () => Math.floor(Date.now() / 1000)

/** Drafts that a window begins with. The sample account has one. */
export const firstDrafts = []

/**
 * Drafts and letters are in memory only, in the page and in the app: no encrypted store on the device is designed yet.
 * @param {import('../../port/port.js').Port} port
 * @param {object[]} [first] drafts that are there from the start
 */
export function createOutbox(port, first = []) {
  /** @type {Map<string, object>} by submission id */
  const rows = new Map()
  /** @type {Map<string, object>} */
  const drafts = new Map()
  let version = 0, moves = 0, number = 0, asking = null, me = null

  function keep(draft, id = `d${++number}`, own = true) {
    drafts.delete(id)
    drafts.set(id, { updated: now(), ...draft, id, own })
    version++
    return drafts.get(id)
  }
  function drop(id) {
    if (drafts.delete(id)) version++
  }
  for (const draft of first) keep(draft, undefined, false)

  function put(row) {
    const old = rows.get(row.id)
    if (!old || ['state', 'failure', 'updated', 'holdUntil', 'sentAgain'].some(k => old[k] !== row[k])) version++
    rows.set(row.id, row)
    return row
  }

  /** Hands a letter over. A repeat uses the same id and the same words, so it can never become a second letter. */
  async function handOver(row, repeat = false) {
    const { id, letter, holdUntil } = row
    moves++
    let answer
    try {
      answer = await port.emailSubmissionSet({ create: { k1: { id, letter, holdUntil } } })
    } catch (error) {
      // A refusal of a repeat says nothing about the first call.
      if (!repeat && !lost(error)) return { refused: error.type, error }
      return { row: put({ ...row, state: 'notKnown' }) }
    } finally { moves++ }
    const made = answer.created?.k1, error = answer.notCreated?.k1
    if (made) return { row: put({ ...row, state: made.state, failure: made.failure, updated: made.updated }) }
    if (error && error.type !== 'alreadyExists') {
      // The server looks for the id first, so it does not have this letter.
      if (rows.delete(id)) version++
      return { refused: error.type }
    }
    put({ ...row, state: 'notKnown' })
    if (error) await ask([id]).catch(() => {})
    return { row: rows.get(id) }
  }

  /** Reads states. An answer that was on its way while a letter was handed over or stopped is old: it is dropped, and this gives false. */
  async function ask(ids) {
    const before = moves, { list } = await port.emailSubmissionGet({ ids })
    if (before !== moves) return false
    for (const { id, holdUntil, state, failure, updated, letter } of list) {
      const old = rows.get(id)
      put({ made: updated, planned: state === 'held', ...old, id, holdUntil, state, failure, updated, letter: old?.letter ?? letter })
    }
    return true
  }

  /**
   * @param {object} letter as the port takes it
   * @param {{holdUntil?: number|null, planned?: boolean}} [options] `planned`: the member chose the time; otherwise the wait is for "Undo"
   * @returns {Promise<{row: object}|{refused: string}|{trouble: string}>} the row says what is known, which can be nothing yet
   */
  async function send(letter, { holdUntil = null, planned = false } = {}) {
    try { me ??= { name: '', address: (await port.sessionGet()).address } } catch (error) { return { refused: error.type, error } }
    const problem = trouble(letter, me)
    if (problem) return { trouble: problem }
    return handOver({ id: newSubmissionId(), letter, holdUntil, planned, made: now(), state: 'notKnown', failure: null, updated: now() })
  }

  /** @returns {Promise<{canceled: true, letter: object|null}|{late: true}|{lost: true}|{refused: string}>} */
  async function stop(id) {
    let answer
    moves++
    try {
      answer = await port.emailSubmissionSet({ update: { [id]: { state: 'canceled' } } })
    } catch (error) {
      return lost(error) ? { lost: true } : { refused: error.type, error }
    } finally { moves++ }
    if (Object.hasOwn(answer.updated, id)) return { canceled: true, letter: put({ ...rows.get(id), state: 'canceled', failure: null }).letter }
    await ask([id]).catch(() => {})
    const { type } = answer.notUpdated[id] ?? {}
    return type === 'cannotUnsend' ? { late: true } : { refused: type }
  }

  return {
    get version() { return version },
    /** Newest first. */
    rows: () => [...rows.values()].reverse().sort((a, b) => b.made - a.made),
    row: id => rows.get(id),
    drafts: () => [...drafts.values()].reverse(),
    draft: id => drafts.get(id),
    keep, drop, send,
    /** Whether something would be gone with the window: a draft of the member, or a letter that the server may not have. */
    atRisk: () => [...drafts.values()].some(d => d.own) || [...rows.values()].some(r => r.state === 'notKnown'),
    waits: () => [...rows.values()].some(r => r.state === 'notKnown'),

    /** Stops a letter and gives it back as a draft, if this device has it. */
    async undo(id) {
      const result = await stop(id)
      if (!result.canceled || !result.letter) return result
      rows.delete(id)
      return { ...result, draft: keep(draftOf(result.letter)) }
    },

    /** Stops a letter that waits for its time and hands it over anew, with a new id. If that is refused, the letter is a draft. */
    async sendNow(id) {
      const result = await stop(id)
      if (!result.canceled || !result.letter) return result
      rows.delete(id)
      const sent = await send(result.letter)
      return sent.row ? sent : { ...sent, draft: keep(draftOf(result.letter)) }
    },

    /**
     * Sends a letter once more, as a new one with a new id. The member has been told that it may arrive twice.
     * The state is read again first: it may have changed since the question was asked.
     */
    async sendAgain(id, options) {
      if (!canSendAgain(rows.get(id) ?? {})) return { changed: true }
      const mark = sentAgain => put({ ...rows.get(id), sentAgain })
      mark(true)
      const back = result => { mark(false); return result }
      try {
        if (!await ask([id])) return back({ lost: true })
      } catch (error) { return back(lost(error) ? { lost: true } : { refused: error.type, error }) }
      if (!canSendAgain({ ...rows.get(id), sentAgain: false })) return back({ changed: true })
      const sent = await send(rows.get(id).letter, options)
      return sent.row ? sent : back(sent)
    },

    /**
     * Repeats what got no answer, and asks for the states. No signal comes when a state changes.
     * @returns {Promise<{back: {refused: string}[], error?: Error}>} `back`: letters that the server does not have after all; they are
     *   drafts now. `error`: why the states could not be read. What was known stays, and the next round asks again
     */
    refresh() {
      return asking ??= (async () => {
        const back = []
        for (const row of [...rows.values()].filter(r => r.state === 'notKnown')) {
          const { refused } = await handOver(row, true)
          if (refused) back.push({ refused, draft: keep(draftOf(row.letter)) })
        }
        try {
          await ask(null)
          // That list leaves out what is final, so the letters of this device are asked for by their ids.
          const open = [...rows.values()].filter(r => r.state !== 'notKnown' && !FINAL.includes(r.state)).map(r => r.id)
          for (let i = 0; i < open.length; i += LIMITS.entries) await ask(open.slice(i, i + LIMITS.entries))
          return { back }
        } catch (error) { return { back, error } }
      })().finally(() => { asking = null })
    },
  }
}
