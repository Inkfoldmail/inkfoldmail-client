import test from 'node:test'
import assert from 'node:assert/strict'
import { createFake } from '../../fake/fake.js'
import { createOutbox } from './outbox.js'
import { canSendAgain, letterOf, words } from './letter.js'

/** An outbox over the fake server, and every call that it made. */
function begin() {
  const fake = createFake(), calls = []
  const port = Object.fromEntries(Object.entries(fake.port).map(([name, run]) => [name, args => {
    calls.push([name, structuredClone(args)])
    return run(args)
  }]))
  const made = () => calls.filter(([name, args]) => name === 'emailSubmissionSet' && args.create).map(([, args]) => args.create.k1)
  return { fake, port, calls, made, outbox: createOutbox(port) }
}
const letter = (more = {}) => letterOf({ to: 'hana.mori@example.com', cc: '', bcc: 'leo.bennett@example.com', subject: 'Tea', body: 'See you there.', ...more })
const many = n => Array.from({ length: n }, (_, i) => `p${i}@example.com`).join(',')
/** A letter in this state. */
async function at(t, state, failure) {
  const { row } = await t.outbox.send(letter())
  if (state !== 'queued') t.fake.settle(row.id, 'sending')
  if (!['queued', 'sending'].includes(state)) t.fake.settle(row.id, state, failure)
  await t.outbox.refresh()
  assert.equal(t.outbox.row(row.id).state, state)
  return row.id
}

test('a letter whose answer is lost is "not known", never sent and never "not sent"', async () => {
  for (const ran of [true, false]) {
    const t = begin()
    t.fake.loseAnswer('emailSubmissionSet', { ran })
    const { row } = await t.outbox.send(letter())
    assert.equal(row.state, 'notKnown')
    assert.doesNotMatch(Object.values(words(row)).join(), /\bsent\b/i)
    assert.ok(t.outbox.atRisk())
    // The repeat has the same id and the same words, so there is one letter at the end.
    await t.outbox.refresh()
    assert.equal(t.outbox.row(row.id).state, 'queued')
    assert.deepEqual(t.made()[1], t.made()[0])
    assert.equal((await t.fake.port.emailSubmissionGet({ ids: null })).list.length, 1)
  }
})

test('a refusal of the repeat ends the doubt only if the server looked for the letter', async () => {
  const t = begin()
  t.fake.loseAnswer('emailSubmissionSet', { ran: false })
  const { row } = await t.outbox.send(letter())
  t.fake.refuse('emailSubmissionSet', 'rateLimit')
  assert.deepEqual((await t.outbox.refresh()).back, [])
  assert.equal(t.outbox.row(row.id).state, 'notKnown')
  t.fake.storageFull(true)
  const { back } = await t.outbox.refresh()
  assert.deepEqual([back[0].refused, back[0].draft.body, back[0].draft.bcc], ['storageFull', 'See you there.', 'leo.bennett@example.com'])
  assert.equal(t.outbox.row(row.id), undefined)
})

test('a letter that is refused at once is nowhere but with the member', async () => {
  const t = begin()
  t.fake.canSeal(false)
  assert.equal((await t.outbox.send(letter())).refused, 'cannotSendYet')
  t.fake.refuse('emailSubmissionSet', 'signedOut')
  assert.equal((await t.outbox.send(letter())).error.type, 'signedOut')
  assert.deepEqual(t.outbox.rows(), [])
})

test('101 recipients or none are refused before anything is sent; the own copy is one of the 100', async () => {
  const t = begin()
  for (const wrong of [{ to: '', bcc: '' }, { to: many(100), bcc: '' }, { to: many(50), cc: 'x@example.com', bcc: many(100).split(',').slice(50).join() }]) {
    assert.match((await t.outbox.send(letter(wrong))).trouble, /Nothing was sent/)
  }
  assert.deepEqual(t.made(), [])
  assert.equal((await t.outbox.send(letter({ to: many(99) + ',P1@example.com', bcc: '' }))).row.state, 'queued')
  assert.equal((await t.fake.port.emailSubmissionGet({ ids: null })).list[0].recipientCount, 100)
})

test('"send again" is offered for unknown, canceled, and not sent; never while it is being sent, sent, or half delivered', async () => {
  for (const [state, failure, offered] of [
    ['queued', null, false], ['sending', null, false], ['delivered', null, false], ['unknown', null, true],
    ['failed', 'refused', true], ['failed', 'keyExpired', true], ['failed', 'undelivered', false],
  ]) {
    const t = begin(), id = await at(t, state, failure ?? undefined)
    assert.equal(canSendAgain(t.outbox.row(id)), offered, `${state} ${failure}`)
    const before = t.made().length, result = await t.outbox.sendAgain(id)
    assert.equal(t.made().length, before + (offered ? 1 : 0))
    if (!offered) { assert.ok(result.changed); continue }
    assert.notEqual(result.row.id, id)
    assert.match(result.row.id, /^[0-9a-f]{32}$/)
    assert.deepEqual(result.row.letter, t.outbox.row(id).letter)
    // Once is enough: the old one does not offer it a second time.
    assert.ok((await t.outbox.sendAgain(id)).changed)
  }
  const t = begin(), { row } = await t.outbox.send(letter())
  await t.fake.port.emailSubmissionSet({ update: { [row.id]: { state: 'canceled' } } })
  await t.outbox.refresh()
  assert.ok(canSendAgain(t.outbox.row(row.id)))
})

test('a device that does not have the letter shows its state and cannot send it again', async () => {
  const t = begin(), id = await at(t, 'unknown')
  const other = createOutbox(t.fake.device('2'.repeat(32)))
  await other.refresh()
  assert.deepEqual([other.row(id).state, other.row(id).letter, canSendAgain(other.row(id))], ['unknown', null, false])
  assert.ok((await other.sendAgain(id)).changed)
})

test('"send again" reads the state first, and does nothing if the letter arrived meanwhile or nobody answers', async () => {
  const t = begin(), id = await at(t, 'unknown')
  t.fake.offline(true)
  assert.ok((await t.outbox.sendAgain(id)).lost)
  t.fake.offline(false)
  assert.ok(canSendAgain(t.outbox.row(id)))
  t.fake.settle(id, 'delivered')
  assert.ok((await t.outbox.sendAgain(id)).changed)
  assert.equal(t.made().length, 1)
  assert.equal(t.outbox.row(id).state, 'delivered')
})

test('undo gives the letter back as a draft; too late, or without an answer, it gives nothing', async () => {
  const t = begin(), first = (await t.outbox.send(letter({ body: 'A **bold** plan' }), { holdUntil: t.fake.now + 15 })).row
  assert.equal(first.state, 'held')
  const { draft } = await t.outbox.undo(first.id)
  assert.deepEqual([draft.to, draft.bcc, draft.subject, draft.body], ['hana.mori@example.com', 'leo.bennett@example.com', 'Tea', 'A **bold** plan'])
  assert.deepEqual([t.outbox.rows().length, t.outbox.drafts().length], [0, 1])
  const late = await at(t, 'sending')
  assert.ok((await t.outbox.undo(late)).late)
  const { row } = await t.outbox.send(letter())
  t.fake.loseAnswer('emailSubmissionSet', { ran: true })
  assert.ok((await t.outbox.undo(row.id)).lost)
  assert.equal(t.outbox.drafts().length, 1)
  assert.equal(t.outbox.row(row.id).state, 'queued')
})

test('a letter for later waits; "send now" stops it first and uses a new id', async () => {
  const t = begin(), holdUntil = t.fake.now + 3600
  const { row } = await t.outbox.send(letter(), { holdUntil, planned: true })
  assert.deepEqual([row.state, row.planned, row.holdUntil], ['held', true, holdUntil])
  const now = await t.outbox.sendNow(row.id)
  assert.equal(now.row.state, 'queued')
  assert.notEqual(now.row.id, row.id)
  assert.equal((await t.fake.port.emailSubmissionGet({ ids: [row.id] })).list[0].state, 'canceled')
  assert.equal((await t.outbox.send(letter(), { holdUntil: t.fake.now + 604_801, planned: true })).refused, 'invalidProperties')
})

test('an answer that is older than an undo does not bring the letter back', async () => {
  const t = begin(), { row } = await t.outbox.send(letter())
  let answer
  const slow = { ...t.port, emailSubmissionGet: async args => { const old = await t.port.emailSubmissionGet(args); await new Promise(go => { answer = go }); return old } }
  const outbox = createOutbox(slow)
  const asked = outbox.refresh()
  for (let i = 0; !answer && i < 100; i++) await new Promise(setImmediate)
  const sent = (await outbox.send(letter())).row
  await outbox.undo(sent.id)
  answer()
  await new Promise(setImmediate)
  assert.equal(outbox.row(row.id), undefined)
  answer()
  await asked
  assert.equal(outbox.row(sent.id), undefined)
})

test('drafts: the newest first, no call of the port, and what is lost with the window', () => {
  const t = begin(), outbox = createOutbox(t.port, [{ subject: 'Summer plans' }])
  assert.ok(!outbox.atRisk())
  const { id } = outbox.keep({ subject: 'One' })
  outbox.keep({ subject: 'Two' })
  outbox.keep({ subject: 'One, better' }, id)
  assert.deepEqual(outbox.drafts().map(d => d.subject), ['One, better', 'Two', 'Summer plans'])
  assert.ok(outbox.atRisk())
  assert.deepEqual(t.calls, [])
})
