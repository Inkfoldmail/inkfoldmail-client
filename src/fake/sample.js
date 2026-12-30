// The prototype's sample account (`prototype/client.js`, `workspace.js`, `access.js`), in the shapes of the server.
// Its names are invented and its addresses are reserved ones.

const PEOPLE = ['Hana Mori', 'Leo Bennett', 'Amara Brooks', 'Sofia Reyes', 'Arjun Patel', 'Claire Wilson', 'Noah Ellis', 'Miles Cole',
  'Ken Ito', 'Jamie Rivera', 'Lucy Walsh', 'David Park'].map(name => ({ name, address: name.toLowerCase().replace(' ', '.') + '@example.com' }))
const ME = PEOPLE[9]

// The prototype's order is newest first. Its times are kept to the minute; "Yesterday" and older days have none, so noon is taken.
const at = (month, day, hour = 12, minute = 0) => Date.UTC(2026, month - 1, day, hour, minute) / 1000
const NOW = at(4, 8, 12)

const INBOX = 1, SENT = 2, ARCHIVE = 4, TRASH = 5, LABELS = 7
const MAILBOXES = [
  { role: 'inbox', name: 'Inbox' }, { role: 'sent', name: 'Sent' }, { role: 'drafts', name: 'Drafts' },
  { role: 'archive', name: 'Archive' }, { role: 'trash', name: 'Trash' }, { role: 'junk', name: 'Spam' },
  ...['Personal', 'Work', 'Travel', 'Keepsakes'].map(name => ({ role: null, name })),
].map((box, sort) => ({ ...box, sort }))

const LETTERS = [
  [0, 'A weekend in Kyoto', 'I found the perfect little place for our weekend in Kyoto! The cherry blossoms should be in full bloom while we’re there. Look at this view along the river.', at(4, 8, 10, 42), 2, false, false, 'Are you free on Friday at 2 PM to plan the trip? I’d love to pick a few spots together.'],
  [1, 'Design review notes', 'Great session today! I put together a few notes on the new onboarding flow. Let’s keep the shorter intro and give the illustrations a little more room.', at(4, 8, 10, 18), 1, true, true, 'Could you share the updated screens by Thursday?'],
  [2, 'Coffee this Saturday?', 'There’s a new little coffee shop on Oak Street with a sunny patio. Want to catch up there this Saturday at 10 AM?', at(4, 8, 9, 56), 0, true, false],
  [4, 'Launch timeline', 'The revised launch schedule is ready. We’re on track for the beta next week. Could you review the milestones before standup?', at(4, 8, 9, 12), 1, true, false],
  [3, 'Postcards from Lisbon', 'Thought you’d love these pastel rooftops and little tiled streets. I picked up a few postcards for you at the market today.', at(4, 8, 8, 35), 2, false, true],
  [6, 'Dinner at our place', 'We’re making fresh pasta on Sunday. Come over around 6 PM and bring your favorite record.', at(4, 7), 0, true, false],
  [10, 'Spring reading list', 'Here are the books we talked about at lunch. I’d start with the short stories and save the novel for your trip.', at(4, 7), 0, false, false],
  [7, 'Studio plans', 'The updated studio plans are ready. I’d love to hear what you think about the layout before we meet.', at(4, 7), 1, false, true],
  [8, 'Kyoto food guide', 'Make time to wander through Nishiki Market. The tea shop at the east end is worth a visit.', at(4, 6), 2, true, false],
  [5, 'Garden updates', 'The tulips are finally out. Come by for tea when you have a moment.', at(4, 5), 0, false, false],
  [11, 'Guest lecture', 'Thank you for joining the design seminar this year. The students loved your talk.', at(4, 4), 1, false, false],
  [0, 'Travel dates', 'April works for me. Shall we take the train?', at(4, 3), 2, false, false, '', ARCHIVE],
  [2, 'Re: Studio tour', 'Thanks for the tour. I loved the new space!', at(4, 2), 1, false, false, '', SENT],
  [6, 'Old address', 'Please ignore my last note. We’ve moved!', at(3, 31), 0, false, false, '', TRASH],
]

/**
 * A draft lives on the device and never on the server, so the prototype's one draft is given out here and not by the fake.
 */
export const sampleDraft = { to: [PEOPLE[3]], subject: 'Summer plans', text: 'Shall we book a few days by the sea?' }

/**
 * @param {{photo?: Uint8Array}} [files] `photo` is `prototype/assets/kyoto.webp`, the picture of the first letter. The fake reads no
 *   files, so a page that wants to show it hands the bytes in
 */
export function sample({ photo } = {}) {
  const letters = LETTERS.map(([who, subject, body, date, label, unread, star, extra = '', box = INBOX], index) => {
    const out = box === SENT, name = PEOPLE[who].name.split(' ')[0]
    return {
      n: LETTERS.length - index,
      mailboxes: [box, LABELS + label],
      keywords: [...(unread ? [] : ['$seen']), ...(star ? ['$flagged'] : [])],
      receivedHour: Math.floor(date / 3600),
      from: out ? ME : PEOPLE[who],
      to: [out ? PEOPLE[who] : ME],
      subject,
      date,
      snippet: body,
      text: out ? body : [`Hi Jamie,`, body, ...(extra ? [extra] : []), name].join('\n\n'),
      attachments: index === 0 && photo ? [{ name: 'kyoto.webp', type: 'image/webp', bytes: photo }]
        : index === 1 ? [{ name: 'Review notes.txt', type: 'text/plain', bytes: new TextEncoder().encode('Onboarding review\nKeep the introduction short.') }]
          : [],
    }
  })
  return {
    now: NOW,
    username: 'jamie',
    password: 'sample password',
    me: ME,
    mailboxes: MAILBOXES,
    letters,
    devices: ['This device', 'Living room · Tablet', 'Studio · Laptop'].map((name, i) => ({
      id: String(i + 1).repeat(32), name, created: at(3, 1 + i), kind: 1,
    })),
  }
}
