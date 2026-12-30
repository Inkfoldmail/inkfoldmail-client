// Draws one letter, as the prototype's `reader` and `mailSecurity` do. What may be shown at which stage of the check is decided here
// (`ui-endpoints.md` 10.7): before the check, and after one that proves nothing, every field is only a claim, and nothing acts on it.
import { html, letterFrame, link } from '../../ui/html.js'
import { avatar, btn, callout, colors, ic, illustration, option, tool } from '../../ui/parts.js'

/** Signs that nobody sees, or that turn the direction of writing, can make a program look like a picture, and one address like another. */
const visible = text => text.replace(/[\p{Cf}\p{Cc}]/gu, c => /\s/.test(c) ? ' ' : '').replace(/\s+/g, ' ').trim()
export const fileName = name => visible(name) || 'attachment'
/** For a narrow place: the end stays, because it says what the file is. */
export const shortName = name => fileName(name).replace(/^(.{20}).{2,}(.{11})$/u, '$1…$2')
/** What is saved: under a readable name, and never with the type that the sender claims. */
export const toSave = (name, bytes) => ({ name: fileName(name), file: new Blob([bytes], { type: 'application/octet-stream' }) })

const PICTURES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif']
/** The attachments that are shown in the letter. An SVG is not one of them: it is a document, not a picture. */
export const picturesOf = letter => letter.check === 'checked' ? (letter.attachments ?? []).filter(a => PICTURES.includes(a.type)) : []

const FAILED = 'This letter failed its check'
const who = person => person ? visible(person.name) || visible(person.address) : '(No sender)'
const outside = html`target="_blank" rel="noopener noreferrer"`

const MARKS = [
  [/^\*\*([^*\n]+)\*\*$/, text => html`<strong>${text}</strong>`], [/^__([^_\n]+)__$/, text => html`<u>${text}</u>`],
  [/^\*([^*\n]+)\*$/, text => html`<em>${text}</em>`], [/^~~([^~\n]+)~~$/, text => html`<s>${text}</s>`],
]

/** The marks of the prototype's editor, and links where the letter may have some. */
function rich(text, links) {
  return text.split(/(https?:\/\/[^\s<>"]*[^\s<>".,;:!?'()[\]]|\*\*[^*\n]+\*\*|__[^_\n]+__|\*[^*\n]+\*|~~[^~\n]+~~)/).map((part, i) => {
    if (i % 2 === 0) return part
    for (const [mark, show] of MARKS) if (mark.test(part)) return show(rich(mark.exec(part)[1], links))
    const to = links && link(part)
    // A text can show one address and lead to another, by letters that look alike: then the real one is shown.
    return to ? html`<a href="${to}" ${outside}>${[part, part + '/'].includes(String(to)) ? part : String(to)}</a>` : part
  })
}

function plain(letter, pictures) {
  const first = letter.from?.name.split(' ')[0], paragraphs = letter.text.trim().split(/\n{2,}/)
  const lines = paragraphs.map((p, i) => i && i === paragraphs.length - 1 && p === first ? html`<p class="sign">${p}</p>` : html`<p>${rich(p, letter.check === 'checked')}</p>`)
  // As in the prototype, the pictures follow the greeting and the first paragraph.
  return [lines.slice(0, 2), pictures.map(({ id, name, url }) => btn('photo:' + id, html`<img src="${url}" alt="">`, 'kyoto', 'Enlarge ' + fileName(name))), lines.slice(2)]
}

function linkList(links) {
  if (!links.length) return ''
  // The whole address is shown, on as many lines as it needs: a letter can write one address and mean another.
  return html`<details class="thread"><summary>${ic('link', 18)} Links in this letter · ${links.length} ${ic('chevron-down', 16)}</summary>${links.map(({ text, to }) =>
    html`<a class="threadRow" href="${to}" ${outside}>${ic('external-link', 18)}<span>${text}<small data-style="white-space:normal;overflow-wrap:anywhere">${String(to)}</small></span></a>`)}</details>`
}

function body(letter, pictures) {
  const framed = letter.html && letterFrame(letter.html, letter.check === 'checked')
  if (!framed || (framed.empty && letter.text)) return plain(letter, pictures)
  return [framed.frame,
    framed.blocked > 0 && html`<small data-style="margin:10px 0">${framed.blocked === 1 ? 'A picture' : framed.blocked + ' pictures'} from the web ${framed.blocked === 1 ? 'is' : 'are'} not loaded: the sender would see that you read this letter.</small>`,
    letter.check === 'checked' && linkList(framed.links), plain({ ...letter, text: '' }, pictures)]
}

function files(letter) {
  if (!letter.attachments?.length) return ''
  const checked = letter.check === 'checked'
  return html`<div class="files">${letter.attachments.map(({ id, name }) => {
    const chip = [ic('paperclip', 15), html`<span>${shortName(name)}</span>`]
    return checked ? btn('download:' + id, [chip, ic('download', 15)], 'fileChip', 'Download ' + fileName(name)) : html`<div class="fileChip" data-style="display:flex;align-items:center;gap:6px">${chip}</div>`
  })}${!checked && html`<small>Files can be saved only from a letter that passed its check.</small>`}</div>`
}

function thread(related, me) {
  if (!related.length) return ''
  return html`<details class="thread"><summary>${ic('messages-square', 18)} In this conversation · ${related.length + 1} letters ${ic('chevron-down', 16)}</summary>${related.map(l => {
    const checked = l.check === 'checked', out = l.from?.address === me.address
    return btn('read:' + l.id, [avatar(portrait(l), 32), html`<span>${l.check === 'failed' ? FAILED : [out && checked ? 'You' : who(l.from), !checked && ' · Not checked yet']}<small>${l.snippet}</small></span>`], 'threadRow')
  })}</details>`
}

/** A portrait would vouch for the sender, so before the check there are only initials. */
const portrait = letter => letter.check === 'checked' && letter.from ? letter.from : { name: who(letter.from) }

/** The edge looked at the sender in three ways, and none of them passed. */
const nobody = auth => Boolean(auth) && ![auth.spf, auth.dkim, auth.dmarc].includes('pass')

/** What the pill in the letter's head says, and its kind. */
export function trust({ check, auth, spam }) {
  if (check === 'failed') return ['Failed its check', 'caution']
  if (check === 'notVerified') return ['Not verified', 'caution']
  if (spam) return [check === 'checked' ? 'Review sender' : 'Not checked yet · Review sender', 'caution']
  if (check === 'checked' && nobody(auth)) return ['Sender not verified', 'caution']
  return check === 'checked' ? [auth?.tls || 'Checked', ''] : ['Not checked yet', '']
}

const pill = (text, kind = '') => html`<span class="protocol ${kind}">${text}</span>`

/** The letter's date by its sender: `['Apr 8', '10:42 AM']`. */
function stamp(seconds) {
  const date = new Date(seconds * 1000), year = date.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }
  if (Number.isNaN(+date)) return ['', '']
  return [date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...year }), date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\s/g, ' ')]
}

function sender(letter, me) {
  const checked = letter.check === 'checked', [day, time] = stamp(letter.date)
  const to = (letter.to ?? []).map(p => p.address === me.address ? 'me' : who(p)).join(', ')
  const card = [avatar(portrait(letter), 44), html`<span><strong>${who(letter.from)}</strong>${letter.from?.name && html`<small class="address" data-style="white-space:normal;overflow-wrap:anywhere">${visible(letter.from.address)}</small>`}<small>${to && 'To ' + to}</small></span>`]
  return html`<div class="sender">${checked && letter.from ? btn('contact:' + letter.from.address, card, 'identity') : html`<div class="identity">${card}</div>`}<time title="The date that the sender wrote"><span>${day}, </span>${time}</time>${checked && tool('reply', 'reply', 'Reply')}</div>`
}

function pager(id, list) {
  const at = list.indexOf(id), next = by => 'read:' + list[(at + by + list.length) % list.length]
  return at >= 0 && html`<div class="pager"><time>${at + 1} of ${list.length}</time>${tool(next(-1), 'chevron-left', 'Previous message')}${tool(next(1), 'chevron-right', 'Next message')}</div>`
}

const back = narrow => narrow && tool('back', 'chevron-left', 'Back to messages')

/** @param {string} trouble why the letter is not there, or an empty text for one that is on its way */
export const drawMissing = ({ id, trouble, narrow, friend }) => html`<section class="reader pane"><div class="utilities">${back(narrow)}</div><div class="scroll letter">${trouble
  ? illustration('This letter could not be opened', trouble, friend, 'read:' + id, 'Try again') : html`<p role="status">Opening the letter…</p>`}</div></section>`

/**
 * @param {object} o
 * @param {import('../../port/port.js').Letter & Partial<import('../../port/port.js').LetterBody>} o.letter
 * @param {boolean} o.opened whether `letterOpen` answered; before that a letter is on its way
 * @param {string} o.trouble why it did not answer, or an empty text
 * @param {{id: string, name: string, url: object}[]} o.pictures
 * @param {import('../../port/port.js').Letter[]} o.related the other letters of the conversation
 * @param {string[]} o.list the ids of the list beside it
 * @param {import('../../port/port.js').Mailbox[]} o.mailboxes
 */
export function drawLetter({ letter, opened, trouble, pictures, related, list, mailboxes, me, narrow, mobile }) {
  const { id, check } = letter, checked = check === 'checked', failed = check === 'failed'
  const role = name => mailboxes.some(box => box.role === name && letter.mailboxIds[box.id])
  const away = role('archive') || role('trash'), seen = letter.keywords.$seen, star = letter.keywords.$flagged
  const labels = mailboxes.filter(box => box.role === null)
  const [state, kind] = trust(letter)
  return html`<section class="reader pane"><div class="utilities">${back(narrow)}${tool('move:' + (away ? 'Inbox' : 'Archive'), away ? 'inbox' : 'archive', away ? 'Move to inbox' : 'Archive')}${!role('trash') && tool('move:Trash', 'trash-2', 'Move to trash')}${tool('unread', seen ? 'mail' : 'mail-open', seen ? 'Mark unread' : 'Mark as read')}${!mobile && !role('sent') && !role('trash') && tool('snooze', 'clock-3', 'Snooze')}${tool('more', 'ellipsis', 'More actions')}${!mobile && checked && html`<span class="divider"></span>`}${checked && btn('ai', [ic('sparkles', 17), 'Ask Ori'], 'ask')}${!mobile && pager(id, list)}</div>
<div class="scroll letter"><article><div class="headline"><h1>${failed ? FAILED : letter.subject || '(No subject)'}</h1>${labels.map((l, i) => letter.mailboxIds[l.id] && html`<span class="tag" data-style="--color:${colors[i % 5]}">${l.name}</span>`)}${tool('star:' + id, 'star', star ? 'Remove star' : 'Star message', star ? 'gold' : '')}</div>
${!failed && sender(letter, me)}
<div class="deliveryMeta" ${failed && html`data-style="margin-top:23px"`}><div class="letterMeta">${ic('mail', 14)}${me.address}${btn('mailTrust', [pill(state, kind), ic('chevron-right', 13)], 'trust', 'View message security')}</div>${letter.cc?.length > 0 && html`<small>Cc ${letter.cc.map(who).join(', ')}</small>`}</div><div class="copy">${failed ? callout(FAILED, 'Its text is not shown, because somebody may have changed it. The letter stays here until you move it.', 'kura')
    : trouble ? [callout('This letter could not be opened', trouble, 'kura'), btn('read:' + id, 'Try again', 'secondary')]
      : !opened ? html`<p role="status">Checking this letter…</p>`
        : letter.text === null ? callout('Not checked yet', 'This device cannot check the letter now, so its text is not shown. The sender, the subject and the date are only what the letter claims.', 'kura')
          : body(letter, pictures)}</div>
${opened && [files(letter), thread(related, me)]}</article></div>${checked && opened && html`<div class="replies">${btn('reply', [ic('reply', 17), 'Reply'], 'secondary')}${btn('forward', [ic('forward', 17), 'Forward'], 'secondary')}${btn('draft', [ic('sparkles', 16), 'Draft with Ori'], 'textlink')}</div>`}
</section>`
}

const CHECKS = [['spf', 'SPF', 'Sending server authorization'], ['dkim', 'DKIM', 'Message signature'], ['dmarc', 'DMARC', 'Domain alignment']]
const ABOUT = {
  failed: [FAILED, 'Somebody may have changed it on its way. Nothing of it is shown, and nothing was deleted.'],
  notVerified: ['Not verified', 'The key that sealed this letter is not safe any more. Do not rely on who it seems to be from.'],
  notChecked: ['Not checked yet', 'The sender, the subject and the date are only what the letter claims.'],
}

/** What the dialog "Message security" shows. */
export function drawSecurity(letter) {
  const { check, auth, from, spam } = letter
  const row = (name, note, value) => html`<div class="securityRow"><span>${name}<small>${note}</small></span>${value}</div>`
  const [title, text] = ABOUT[check] ?? (spam ? ['Check this sender', 'This letter looks like spam.'] : nobody(auth) ? ['Sender not verified', 'None of the checks of the sender passed. The name and the address may be false.'] : auth ? ['Transport security', 'Recorded by your own mail server when the letter arrived.']
    : ['Checked on this device', 'The letter is as your mail server sealed it. It has no record of how it travelled.'])
  return [callout(title, text, 'kura'),
    from && row(check === 'checked' ? 'Sender' : 'Sender, as claimed', visible(from.address), ''),
    check === 'checked' && auth && [
      row('Mail transport', 'Server connection', /^TLS/.test(auth.tls) ? html`<span class="protocol good">${ic('shield-check', 13)}${auth.tls}</span>` : pill(auth.tls || 'Unknown', 'caution')),
      CHECKS.map(([key, name, note]) => row(name, note, pill(auth[key] ? auth[key][0].toUpperCase() + auth[key].slice(1) : 'Unknown', auth[key] === 'pass' ? 'good' : 'caution'))),
      html`<p class="explain">Transport encryption protects a connection. It does not seal your message from end to end.</p>`],
    option('privacyLab', 'lock-keyhole', 'About encrypted mail')]
}
