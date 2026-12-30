# The client's build plan

Status: **proposed**, for the CEO and the CTO. State of the sources: 2026-12-30.

- "Server" is [Inkfoldmail/inkfoldmail](https://github.com/Inkfoldmail/inkfoldmail), read at `main` = `096d2ec`.
- "Prototype" is [`app-prototypes`](https://github.com/Inkfoldmail/website/tree/main/app-prototypes) of the website
  repository, read at `f6dc9db`.
- Paths such as `docs/api/ui-endpoints.md`, `spec/SPEC.md`, `scr/066…` and `plan/tasks/T51.md` are files of the
  server repository. An **SCR** is a numbered request there that settles a part of the design. "Accepted" means
  that the design is settled, not that it is built. A **card** (T51b) is one piece of server work, one pull request.
- The CEO's answers of 2026-12-30 are quoted in their exact words, as the CTO passed them on. They stand in section f.
- Every claim is a source, or carries one of these words: **measured** (counted in the files for this plan),
  **judgment** (an opinion), **recalled** (from memory, to be checked before use), **open** (nobody has decided).

## a. Summary for the CEO

**What we build.** The whole prototype, with its look unchanged: fonts, colours, illustrations, animations and films.
Your words: "we wont to use everything from prototype including fonts, style colors, illustrations, animations
everything pixel to pixel as is". A check in our build compares our screens with the prototype's (card C13).

**In which order.** The screens are built and run in the browser first. The Mac app follows directly after, with the same
screens. The first part is mail for one member, from start to end: join with an invite, write down the 24 recovery
words, sign in, read, write and send, see clearly when it is unknown whether a letter went out (with "send again"),
and add a second device. Then come recovery, the web page as a real client, search, the administrator's screens,
calendar and contacts, and Ori's writing help. **Nothing is dropped;** every screen group has a phase in section c.

**Why the Mac app must follow so soon.** In the server's accepted design, which you kept ("keep with your original spec
for security"), an account begins in an installed app or in the command-line client, never on a web page. The same holds
for the 24 words, for adding or removing a device and for recovery. The first login in a browser is confirmed by an app,
or done with twelve web words that an app made before. After that the page can be the daily client: read, write, send, sort.

**What will differ from the prototype.** Only a text that promises what our server does not do, for example a password
reset by a code. Each such change is listed for you in section b. Some screens are new, because the prototype has none
for them (the 24 words, the invite, "unknown"); they are drawn from the prototype's parts.

**What it needs from the server that is not built yet.** Almost everything that a screen talks to. The server's own
document says: "No endpoint answers yet." Pieces are merged, but no screen of the prototype can work against the
real server today. We can still build the screens now, against a pretend server that follows the real one's rules.
Calendar, contacts, rules, snooze and parts of the administrator's screens also need new server design first.

**Main risks.**
1. *The screens are done before the server.* Then we have a good-looking app without mail. The first cards are
   chosen so that nothing in them is wasted if the server is late.
2. *The technique for the app is not proven.* Two short trials come early to find out (cards C11 and C12).
3. *A web page is weaker than an app.* Whoever controls the server that sends the page can change it and read the
   mail of members who use it. The server's design says so, and members must be told.
4. *No human cryptographer reviews the design.* You decided: "I dont want paid cryptographer's review. Fable should do it
   thoroughly." So the review is done by Fable 5.2, and no screen may suggest that a human expert has done it.
5. *Two groups of files carry a legal risk that is yours.* The handwriting font's note allows commercial use but does not
   say that we may pass the file on. The twelve portraits look like photographs of people, and no note says where they
   come from. We use both, as you decided.
6. *The server's rule for web pages blocks the prototype's fonts, films and most pictures today.* The rule must be
   changed first (section d, v).

**What I need from you** is in section f, together with the answers you already gave.

## b. The prototype's screens against the server

The prototype's catalogue (`catalog()` in `build.py`) lists 133 screens. They are grouped here; every key stands in exactly
one group (*measured*, see "Evidence" in the pull request).

| State | Groups | Screens |
|---|---|---|
| **Server has it (merged)** | 0 | 0 |
| **Designed, not merged** | 18 | 42 |
| **Nothing in the server's design** | 14 | 61 |
| **Client only** | 7 | 30 |

**Why zero.** Merged code covers parts below the screens: the tables for mailboxes, uploads and submissions
(T16c1, T16c5), the `Session` answer over HTTP (T18b2b), upload and download (T20c3), the WebSocket's conversation
(T20b), the core of login, invites and enrolment (T21, T22 and T32 parts, T37a, T37c), and the first part of the shared client
library (T51a). `vault-core`, the program that would answer, stops at its start.

Method names below (`EncryptedEmail/get`) are the server's. Where a row says "waits", it names cards or open points
of the server repository; section f explains the open points.

### Designed, not merged

| # | Group, with the catalogue's keys | What it shows | Server calls or data | Designed where, waits for |
|---|---|---|---|---|
| D1 | **Letter lists**: `inbox` `unread` `starred` `archive` `trash` `spam` | Rows with sender, subject, preview, star, label | `Mailbox/get`, `EncryptedEmail/query`, `/get`, `/changes`. The server sends ciphertext; the client opens each row. Keywords: `$seen` `$flagged` `$answered` `$forwarded` `$draft` only | `ui-endpoints.md`; T16c2 (open PR 219), T18b2c, T19a, T51f; T05d |
| D2 | **Read a letter**: `letter` `photo` | One letter, its pictures, its thread | `Thread/get`, `/jmap/download/…`, then open and check on the device in three stages (`ui-endpoints.md` 10.7) | T05d, O-13, O-15, O-24, T51h |
| D3 | **Act on letters**: `actions` `bulk` | Archive, trash, star, mark read, many at once | `EncryptedEmail/set`, at most 256 entries. No permanent delete: offer Trash | T18b2c, T19a, T51f |
| D4 | **Folders and labels**: `add-label` `more-folders` | Make and pick labels | `Mailbox/get`, `/set`. A label is a mailbox with an encrypted name; at most 256 | T16c1 merged; T19a, O-10 |
| D5 | **Write and send**: `compose` `formatting` `reply` `forward` | The editor, recipients, send | `Key/get` for the submission key, `EmailSubmission/set`, `/get`; states `held`, `queued`, `sending`, `delivered`, `failed`, `canceled` (`ui-endpoints.md` 11.3), and `unknown` (SCR-005) | SCR-005, SCR-096; T24e (which itself waits for SCR-003 and SCR-004, not written), T25a, T51i; O-23 |
| D6 | **Attachments**: `attachments` | Add files to a letter | `/jmap/upload/{accountId}`; 72 MiB at most | Upload merged (T20c3); what is sealed: O-23 |
| D7 | **Send later**: `scheduled` | Letters that wait for an hour | `holdUntil`, at most 7 days ahead | As D5 |
| D8 | **Sent letters**: `sent` | What the member sent | The copy a member sends to oneself, filed only after its check | SCR-061 3.5; T25a, T51i; SCR-006 (not written) for real sent copies |
| D9 | **New mail and alerts**: `notification` `alerts` | A notice, a list of notices | `/jmap/ws` while open; `PushSubscription/set` and the push relay while closed. A push says only that there is a new message | SCR-077; T20c4, T26, T40 |
| D10 | **Sign in**: `login` | Address and password | `/auth/login/start`, `/finish`, `/auth/refresh`, `/auth/logout` | T22d4, T51b, T51c, T51d |
| D11 | **Join with an invite**: `registration` `ready` `accept` | From an invite to an open mailbox | `/enrol/password/start`, `/enrol/account`, `/enrol/activate` | SCR-070, SCR-101; T37e, T51n; O-08 |
| D12 | **Recovery**: `recovery` `reset` `recover-device` | A lost device or password | `/recovery/wrap`, `/recovery/password/start`, `/recovery/device`. **Only the 24 words help**, with the recovery sheet | SCR-071; T37g, T51p |
| D13 | **Devices and lock**: `keys` `link` `sessions` `security-center` `locked` | The member's devices, link a new one, remove one, lock the app | `Key/get`, `Device/get`, `/set`, `/revoke`; `/link/*` with a QR code and six digits. The lock itself is the client's | SCR-071, SCR-082; T37f, T47b, T51o |
| D14 | **Own addresses**: `personal` | The member's aliases; stop one | `Alias/get`, `Alias/set` (`state`, `encLabel`) | T47c |
| D15 | **Security of a letter**: `mail-security` `outgoing-security` | SPF, DKIM, DMARC, transport | The sealed result that the edge made; shown only after the check of D2 | T05d, O-24 |
| D16 | **Administrator, members**: `members` `quota` `invite` `pending` | List, invite, limit, suspend | `Account/get`, `/query`, `/set`, `/offboard`; `Invite/set` | SCR-070, SCR-073; T34b, T35a, T37e |
| D17 | **Administrator, domains list**: `domains` | The hosted domains | `Domain/get` | SCR-073; T34b |
| D18 | **Administrator, activity**: `audit` | Who did what | `AuditLog/query` | SCR-073; T34b |

### Nothing in the server's design

"Checked in" says where I looked. A state here means "I found nothing there", not "it is refused for ever".

| # | Group, with the catalogue's keys | What it shows | Checked in, and what is there instead |
|---|---|---|---|
| N1 | **Drafts**: `draft` `edit-draft` | Unfinished letters | `EncryptedEmail/import` answers `unknownMethod` until SCR-006 and SCR-007 are answered (SCR-061 3.5); SCR-006 has no file yet. **First client: kept on this device only** |
| N2 | **Snooze**: `snooze` `snoozed` | A letter comes back later | No mention in `spec/`, `adr/`, `scr/061`. Could work on the device (idea 003) |
| N3 | **Calendar**: `calendar` `month` `quiet-day` `new-event` `event` `meeting` `recurrence` `series` `invitation` `rsvp` | A calendar, meetings, answers | CalDAV is a non-goal (spec B0.2); no store for events |
| N4 | **Contacts**: `contacts` `person` `new-contact` `contact-edit` `favorites` `transfer` | An address book | CardDAV is a non-goal (spec B0.2); no store for contacts |
| N5 | **Ori, writing and suggesting**: `ori` `thinking` `compose-ai` `ori-model` `ai-calendar` `ai-contact` | An assistant | Nothing. The server cannot read mail, so only a model on the device fits |
| N6 | **Rules and blocked senders**: `rules` `rule` `blocked` | Sort or block by itself | Spec B8 puts encrypted rules under "v1 or later"; no calls |
| N7 | **Codes**: `verify` `verify-mail` `two-step` | Six-digit codes by mail or app | Nothing. **In conflict with the design:** sign-in is already a password **and** a key that the device keeps. The screens stay in the plan; what they do is a question for the CEO (section f) |
| N8 | **App passwords**: `token` | A password for another mail program | IMAP and POP3 are non-goals (spec B0.2), so no other mail program could use one. **In conflict with the design;** the screen stays in the plan and the CEO decides (section f) |
| N9 | **Encryption demo**: `security` `secure-compose` `sealed` `opened` | Seals a sample letter in one tab | A demo with its own cryptography. That code is not reused. The screens keep their look; the function behind them needs `KeyLookup/query`, which the server lists last, and a ruling on what they may promise |
| N10 | **Make or approve an alias**: `alias` `new-alias` `approval` `addresses` | Ask for and grant addresses | `Address/get`, `/set` answer `unknownMethod` until SCR-003, and no such file exists in the server repository |
| N11 | **Add and check a domain**: `new-domain` `dns` `timeout` | DNS records to set | `Domain/set` answers `unknownMethod` until SCR-003. The operator's `inkfoldmail doctor` is meant for DNS checks |
| N12 | **Administrators for one domain**: `admins` `grant` `scope` | Rights per domain | Roles are owner, admin and member for the **whole** install (SCR-073). Several domains are in scope (spec B0.1), administrators per domain are not |
| N13 | **Storage overview**: `storage` | Room given to members | No such call. A member's limits come with `Account/get`; how much a member uses is shown to no administrator (SCR-073). A member sees the own "storage used" with `Quota/get` (T47a): a line in the settings, new to the prototype |
| N14 | **Running the installation**: `overview` `system` `pairing` `protections` `flow` `arrival` `queue` `buffering` `backup` `setup` `server` `server-status` `protocols` | Health, pairing, queue, backup | `Install/get`, `/set` are names without a shape (O-31, SCR-033). The operator uses `inkfoldmail init`, `inkfoldmail doctor` and `inkfoldmail-admin` in a terminal |

### Client only

| # | Group, with the catalogue's keys | What it shows | Note |
|---|---|---|---|
| C-a | **Search**: `search` `tools` `no-results` | Find a letter | Server-side search is a non-goal. Needs an encrypted store on the device (**open**); until then only what is loaded. On the page the search is in memory only (SCR-066) |
| C-b | **Ori, finding**: `ori-find` `ori-results` `ori-recap` | Questions about own mail | Runs over the same local store |
| C-c | **Several mailboxes in one app**: `accounts` `studio` `add-account` | Switch between accounts | Each is a separate sign-in |
| C-d | **Signature**: `signature` | Text under a letter | On this device only: the server has no place for preferences |
| C-e | **Looks and settings**: `settings` `profile` `large` `handwriting` `dense` `empty` `drawer` | Theme, text size, spacing, empty states | Portraits and display name: no call found, so local |
| C-f | **Paper and seasons**: `send` `incoming` `friends` `paper-moments` `seasons` `summer` `autumn` `dusk` `night` | Animations, films and scenes | Built with the screens they belong to, with the prototype's own version for reduced motion. The prototype's notes: "Never infer remote delivery from a finished animation." |
| C-g | **Demo parts**: `demo-users` `platforms` `devices` `install` | Switch sample persons, previews of platforms, install as a web app | They stay in `prototype/` and in the test build on the fake server. Whether a member sees any of them is a question for the CEO. "Install as a web app" and the offline mode need a manifest and a service worker, which SCR-066 and SCR-082 rule out |

### Screens the server needs and the prototype does not have

These need a design first. **The designer's list,** drawn from the prototype's parts:

1. The invite: scan or paste it, valid 24 hours, used once.
2. The 24 recovery words with the **recovery sheet**; the member types the words in again before anything is sent.
3. The six digits of a device link, typed on the old device. (The prototype has a tick box, which SCR-071 rejects.)
4. **Recovery with the 24 words:** the words and the sheet, the list of devices, what to revoke, a new password.
5. **The web screens:** the login with a picture that an app scans, or with the twelve web words; "stay signed in" or
   "shared computer"; signed out, ended and "not known whether you are signed out"; the list of web sessions. And in the app:
   switch web access on, confirm a login, make web words, with the texts of SCR-082, part 5.
6. "Unknown, send again": the CEO's words are "yes, clear "unknown" status with a "send again" button and a warning
   that it may arrive twice".
7. "Not checked yet" and "failed its check" for a letter. A letter that failed is shown as failed and never removed.
8. "This device was removed" (`deviceRevoked`; the client deletes no key), "account suspended", "no connection".

### Texts that change, for the CEO

The look does not change: layout, type, colour, art and motion stay. **A text changes only where it promises what the
server does not do.** This is the list so far; every later change is added here in the pull request that makes it. New
texts are proposals.

| Where | The prototype says | Why it cannot stay | Proposed |
|---|---|---|---|
| Lost password (`reset`, `recovery`) | "Reset your password", "Try the demo code." | Only the 24 words help; there is no code | "Recover with your 24 words" |
| After sending | "Delivered to demo inbox", "Inkfoldmail · Demo delivery" | The server first knows only that the letter waits or is being sent | "Waiting to be sent", "Being sent", "Sent", "Unknown", as the state is |
| After sending | "Undo send" | `ui-endpoints.md` 11.3: call the button "Undo" and promise no more | "Undo" |
| Send later | "Keep this demo open until delivery." | The server sends it when the device is off | "We send it at this time. At most 7 days ahead." |
| Letter header | "TLS 1.3 · Demo" | It must come from the edge's sealed result | The result, or nothing before the check |
| Accept an invite | "I saved the simulated recovery kit offline" | The member must type the words in again | New screen, number 2 above |
| Every screen | "Demo", "Simulated", "Sample" where the real function works | It would be untrue | The word goes, the rest stays |
| The courier (`send`, `incoming`) | "Undo send", "Inkfoldmail · Demo delivery" | As above. C04 has the flight; the line under it comes from C07 and C14 | "Undo", and the state that is known |
| A pane or a button whose card is not built (C04) | Nothing: the prototype has them all | It would be an empty window. Goes away with the last card | "Not built yet", "This screen comes with a later card." |
| The folders do not load (C04) | Nothing: it has no server | The member would see no labels and not know why | "Your folders could not be loaded" |
| Letter header (C06) | "Personal", the name of a demo account | One client has one account | The member's own address |
| "Message security" (C06) | "Example protocol results · No live server check." | It would be untrue where the result is real | "Recorded by your own mail server when the letter arrived.", or what is known instead |
| A letter that is not checked, not verified, failed or not there (C06) | Nothing: the prototype checks nothing | Number 7 of the designer's list | "Not checked yet", "Not verified", "This letter failed its check", "This letter could not be opened", each with one sentence |
| Sender (C06) | Only the name | A name can look like another address | The address under it; "Sender not verified" where SPF, DKIM and DMARC all did not pass (the CTO's working reading, for the CPO) |
| HTML mail (C06) | Nothing: the prototype has none | Pictures from the web and links need a word | "2 pictures from the web are not loaded: the sender would see that you read this letter.", "Links in this letter" |
| Lists (C05): the button beside "Inbox", and "Inbox tools" | "Check mail · Receive a demo letter", "Receive a demo letter" | It asks the server; nothing is invented | "Check mail". After it: "Your mail is up to date" |
| Lists (C05): "Message actions" of a sent letter | "Receive a demo reply" | A demonstration | The line goes |
| Lists (C05): no connection | Nothing: it has no server | The member would take an empty or an old list for the truth | "No connection" or "Your letters could not be loaded", "Your letters come as soon as your server answers.", "Please try again in a moment.", "Try again" |
| Lists (C05): a change that failed | Nothing | It is put back, and the member has to know | "Your server refused the change", "No answer from your server. The change may not be saved", "2 of 3 letters updated"; for a label "There is no room for another label", "Your server refused the label", "No answer from your server. Look for the label before you try again" |
| Lists (C05): a letter that failed its check | Nothing | It stays in the list, and none of its words is shown | "Unknown sender", "This letter failed its check", "It is kept, and cannot be shown." |
| Sign in (C08) | A row with the server, a field "Mailbox name", "Demo password", "Explore the sample inbox" | The port's `login` takes only a password, and signed out it gives no name or server; demo words | Only "Password". The two rows can come back as fixed text once the port gives them |
| Sign in on the page (C08) | The form | The page's login is C16's | "Not built yet" |
| Workspace (C08) | The role; "Admin console" | The port gives no role; administration is off | Only the address; no such row. New in the app: "New password" |
| Removed, suspended, no connection, a wait, a logout that is not known, a new password (C08) | Nothing | New screens and messages | The texts in `src/account/session/texts.js` and `app/new-password.js` |
| `two-step`, `verify`, `token`, `security` | "Two-step verification", "App passwords", "Encrypt body" | In conflict with the design (N7, N8, N9) | **No change before the CEO's answer** |

New texts never call the mail "end-to-end encrypted" (`ui-endpoints.md`, line 55). The prototype does not use that phrase
as a promise.

## c. Scope and phases

**Proposed, for the CEO and the CTO.** The target is the whole prototype. The CEO: "I want full fledged UI and supporting
functionalities in the backend".

**Phase 1: mail for one member, from start to end,** with the prototype's look, films and animations included:

1. Join with an invite; the 24 words and the sheet; sign in and out (D10, D11).
2. Folders and labels, lists, read, star, archive, trash (D1 to D4), security of a letter (D15). HTML mail in an isolated
   frame, no remote pictures.
3. Write, reply, forward, attach, send, send later; undo; every state of D5, with "send again" where the server's table allows it (D5 to D8).
4. Drafts on this device only (N1), with a line that says so.
5. The member's devices, link a second one, remove one, lock (D13).
6. New mail while the app is open (the WebSocket half of D9).
7. Settings, light and dark, text size, spacing, signature (C-d, C-e); paper, seasons, films and the courier's animation, with
   reduced motion as the prototype has it (C-f).

**The order inside phase 1.** (1) All its screens in the browser, against the fake server. (2) Directly after the frame
stands (C04), the Mac shell around the same screens (C11). (3) The real core, as the server's cards arrive. The Mac shell
cannot wait until the end, because joining, the 24 words, devices and the confirmation of a web login need an app.

**Screens of later phases can be built early on the fake server** when there are free hands. Their cards are not written yet.

| Phase | Groups | What | Waits for |
|---|---|---|---|
| **1** | D1 to D8, D9 (while open), D10, D11, D13, D15, N1, C-d, C-e, C-f | Mail for one member | Section b, row by row; O-08 for keys that last |
| **2** | D12 | Recovery with the 24 words | T37g, T51p. It may follow phase 1: asked whether "lost phone means a new account" is acceptable for the first install, the CEO said "yes and how data recovery will work?" |
| **2** | (the same screens as phase 1) | The web page as a **real** daily client | The cards of SCR-082 (none released); T51q; the web part of T20c4; the public name and its certificate; the amended page rule (section d, v); an app or the command-line client to switch web access on; the reworded condition on real mail (section f) |
| **3** | C-a, C-b, C-c, D14, N2, N6 | Search, Ori's finding, several mailboxes, own addresses, snooze, rules and blocking | The encrypted store on the device; T47c; idea 003 (open pull request 235) and its requests |
| **4** | D16, D17, D18, N10, N11, N12, N13, N14 | The administrator's console: members, invites, domains and DNS, addresses, administrators per domain, storage, running the installation | T34b, T35a, T37e; SCR-003 and SCR-004; `Install/*` (O-31, SCR-033); idea 002 (open pull request 234) and its requests |
| **5** | N3, N4 | Contacts, then calendar, then invitations | Idea 001 (open pull request 233), its request on the server, O-10 |
| **6** | N5, N9, D9 (while closed) | Ori's writing help on the device; sealed letters to others; push notices; iOS, Android and Windows | A choice of a model on the device; `KeyLookup/query`; T26, T40; T51m; accounts for signing |
| **Question 3 in f** | N7, N8 | Codes and app passwords: the screens stay, their function waits | The CEO's answer |
| **Question 4 in f** | C-g | Demo parts | The CEO's answer |

The administrator's screens belong in the installed app: SCR-082 (1.2) serves no method of administration to the page, and
"an owner who uses the page is a plain member there".

**What the page never offers,** by the accepted texts: joining, linking, recovery, a new password, the 24 words, removing or
renaming devices, changing keys or addresses, invites and administration. It does log in and out, stay signed in or forget,
read, write, send, move, label, and show and end web sessions.

A second device needs a second installed app or the command-line client (SCR-071). The cards of that client (T51j, T51k)
contain no command for linking, so today's plan means a second Mac.

**The first real install does not wait for this client by any text I found.** ADR-020 (proposed) runs the pilot with the
command-line client. That client may join by the design (SCR-070), but its cards leave joining out (section f).

## d. Technical options

### (i) One code base, or five

| Option | For | Against |
|---|---|---|
| **A. One interface in web technology; in each native app a thin shell shows it and a Rust core does the work** | One set of screens; the prototype is already this; the web page comes from the same source | Depends on each system's web view; less native feel; the shell is a new dependency |
| B. Separate native apps | Best fit to each system | Five interfaces to write and test; the prototype's code is thrown away |
| C. Web page only | Smallest | Cannot do the scope: joining, the words, linking and recovery need an app or the command-line client (SCR-066, SCR-070, SCR-071, SCR-082) |

**Recommendation (judgment, medium confidence): A.** The screens run in the browser first; macOS is the first shell, as the CEO
chose. It is also the only one of the five where the server's shared crates are built and tested today. The shell to try first is Tauri (*recalled*: Rust core, system
web view, desktop and mobile). The server's texts choose no toolkit, and I could not check its licences.
**What would change it:** C11 fails on the key store, on the connection's pin or on isolating mail; or a licence in the
shell is outside the allowed set. The strongest alternative is then a small hand-written shell for each system: fewer
dependencies to check, more shells to keep.
**Not proven by a trial on macOS alone:** the reach to phones, which is the reason for A. So C11 also builds and starts the
shell for one phone, or says that it could not. Key store, push and camera may need native code there (*recalled*).

### (ii) Where the cryptography runs

| Option | "The same code is tested once" |
|---|---|
| **A. The server's Rust crates**: compiled into the app, and to WebAssembly for the page | Holds. SCR-067 on the shared library: "written and tested once, not once for each of five platforms" |
| B. A second implementation in JavaScript | Broken: every rule on keys, tokens, lost answers and formats exists twice and can differ. `ui-endpoints.md` says "do not write this again" of the crates |

Crates needed, from the server's `crates/`:

| Crate | For | State |
|---|---|---|
| `inkfold-client` | Login, proofs, tokens, mail calls, joining, linking, recovery | T51a merged; the rest not started |
| `inkfold-wire` | The shapes of requests and answers | Exists |
| `inkfold-crypto`, `inkfold-envelope`, `inkfold-pgp` | Open and seal letters | Exist; T05d and O-23 block real letters |
| `inkfold-keybundle`, `inkfold-signed` | Keys, the signed device list | Exist |
| `inkfold-relay-proto` | Push notices | Later |

The server's eight shared crates are compiled for WebAssembly and for iOS by a gate. On iOS nothing has been run. In
WebAssembly the tests of one card ran once under Node; the known answers of the crypto crates did not and are owed, and nothing
has run in a browser (SCR-068).

**Recommendation (judgment, high confidence): A.** All rules, all formats and all cryptography on mail are in the Rust crates.
**One exception, on the page only,** and SCR-082 (1.10) demands it: WebAssembly "cannot hold or use a `CryptoKey`: signing and HKDF
are calls of the browser that JavaScript makes". So in a remembered browser one small, named JavaScript file asks the browser to
make and use the proof key and to derive 32 bytes from the browser half, and hands them to the Rust code. It does nothing else.
**What would change it:** T51b measures the login in WebAssembly, with this rule: "If one login needs more than 10 s
(*judgment*), stop and ask". That would put the page in doubt, not the native apps. The same holds if a browser we name cannot keep an Ed25519
key that scripts cannot read: C12 tries it.
**Known obstacle:** the tools that connect Rust to JavaScript or Swift write `unsafe` code, which the server's rules forbid
in first-party crates. SCR-067 leaves this to "the first card of an app": that is C11 and C12.

### (iii) Plain JavaScript or a framework

*Measured:* the prototype is about 265 KB of hand-written source: 195 KB JavaScript in 10 files and 69 KB CSS, without
its older `admin/` folder. No framework, no packages, one Python script as the build, its own checks in Python with
Playwright. State is a set of global variables shared by files in a fixed order. Screens are strings put in with `innerHTML`.

| Option | For | Against |
|---|---|---|
| **A. Keep plain JavaScript, cut into modules** | Keeps the look and the checks; nothing third-party in the shipped page, as SCR-066 asks: "The page has no package from npm unless the CTO decides otherwise" | We write our own small rules for state and drawing |
| B. A framework | Escapes text by default; familiar | A rewrite of all screens before the first one works; needs the CTO's exception on npm |

**Recommendation (judgment, medium confidence): A**, with three rules: modules with imports instead of globals; one
place that changes state; and no text of a mail ever through `innerHTML` (SCR-066: "No text of a mail reaches
`innerHTML`"). **What would change it:** after C05 to C07, if the same screen shows old state in repeated bugs,
or the drawing code grows into a framework of our own.
*Measured:* 23 lines in five scripts use `innerHTML` today. C04 replaces them with one reviewed function that builds HTML and
escapes every value unless told otherwise.
A type checker over JSDoc comments, in CI only and never shipped, would help. It comes from npm, so it is the CTO's choice.

### (iv) How the web page stays signed in

SCR-082 (accepted, nothing built) settles this; the client only follows it.

- The web login is **off** until an install and a member turn it on.
- The first login in a browser: the password, then an installed app scans a picture and confirms, or twelve web words.
- "Stay signed in" stores in the browser: a proof key that the browser will not hand out, half of a secret (the vault
  has the other half), the web keys as ciphertext, the tokens and the device id.
- "**Never the ARK, the AIK's secret half or the 24 words. No mail, no subject, no list and no search index.**" (The
  ARK and AIK are the account's root keys.)
- It ends after 30 days without a visit. Safari may delete it after seven days of use without a visit.
- On a shared computer nothing is stored: it ends after 15 minutes idle and after 12 hours at most.

**Consequence:** the prototype keeps the chosen companion and the list's width in `localStorage`. SCR-066 allows no `localStorage`
on the page, so there they last until the page is closed, unless the CTO adds them to the list of what the browser may keep.
The app may keep them. The offline mode cannot come to the page: that is a function, not the look. **What would change it:** only a new SCR.

### (v) How a member can trust the client

The prototype's notes: "Resolve the trust model before hosting a production web client." The server's texts answer it,
and the answer is not comfortable (SCR-066):

> **The price:** whoever controls the server that sends the page can change it, and then reads all mail of a member who
> logs in with it, or whose browser is remembered, each time the page is opened. Native apps keep the promise.

> **What does not help against the host that sends the page:** a Content-Security-Policy, hashes of scripts, a service
> worker, open source.

| Option | Trust |
|---|---|
| **A. Installed app, signed, from a release** | The member trusts one release, not each visit. Signing needs accounts and perhaps money: the CEO's |
| B. Page served by the member's own vault, built into its signed release (SCR-066's choice) | Good against outsiders; not against whoever controls the vault |
| C. Page from a public web host | One more party that can change the page. Not in the design |

**Recommendation (judgment, high confidence): A is the client we recommend to members; B is offered with SCR-082's
warning texts and stays off by default; never C.** **What would change it:** a way for browsers to check a page's
origin and version independently of its host; I know of none that is ready (*recalled*).

**The page carries the same fonts, pictures and films as the app.** Today SCR-066 stops that. It serves five files (`/`,
`/app.js`, `/app.css`, `/app.wasm`, `/icon.png`), its policy starts with `default-src 'none'` and names neither fonts nor media,
and every visit loads everything again. The installed app is not under this rule: it carries its files itself.

> **Owed by the server CTO, before the page card: an amendment of SCR-066.** It has to say:
> 1. **A closed list of asset paths:** the exact names of our fonts, pictures and films, the same bytes for everybody, no token, `GET` only.
> 2. **Fonts and media from the page's own host:** `font-src 'self'` and `media-src 'self'`, and nothing from any other host.
> 3. **A caching rule for these files alone.** They hold no secret. Without it each visit loads about 7.7 MB again, of which the
>    films are 3.7 MB (*measured*).
> 4. **The size cap.** The page's files are compiled into `vault-core`, and the spec allows 25 MB for each binary (B1.3). Does the cap
>    hold with 7.7 MB of assets, or do they count apart?
>
> *Judgment:* the cost for security is small. These files cannot run, and the host that could change them already sends the script.

Until then our own builds use the **proposed** policy: SCR-066's, plus point 2. No card may switch on a policy that blocks our
own assets.

## e. Build cards

**How the parts fit.** Screens call **one file, the port**. Its typed calls sit **above the cryptography**: they give out letters
that are already opened, each with its state (not checked, checked, failed), and take a letter that is not yet sealed. They use the
server's names where a call matches one of the server's. A screen never sees a ciphertext, a proof or a token.
Behind the port is either the **fake** (inside the page, sample letters, no cryptography) or, later, the **real core**
(`inkfold-client`: T51f to T51i give out opened letters too). Screens never know which. This lets screens start now and keeps the real rules in Rust.

**Rules for every card.** One card, one branch, one pull request; never push to `main`. No personal name, real domain
or home path. No new dependency without the CTO. No secret in the repository. Demo identities use reserved names
(`.example`). Every card brings the films and animations of its screens, adds its screens to C13 and lists each changed text in
section b. Every screen works by keyboard and with reduced motion. A text never promises more than the server does.

| Card | Owns | What is done at the end | Its tests | Waits for |
|---|---|---|---|---|
| **C01 Import** | `prototype/`, `prototype/ASSETS.md` | The prototype's source, **all** assets and checks, **byte for byte**, with the licence files and the source commit. Not `release/` and `screenshots/`: they are most of its 155 MB and can be rebuilt. `ASSETS.md` names each asset group, its licence file or "none", and the CEO's answer | A script compares each file's hash with the source commit; every asset has a line in `ASSETS.md` | Nothing |
| **C02 Build and checks in CI** | `.github/workflows/`, `tools/ci/` | The prototype builds and its checks `tests/smoke.py` and `qa/end.py` run on each pull request, on the free tier. Versions pinned. **Somebody reads the scripts before the first run** and says so in the pull request | The workflow itself; one broken line on a trial branch must turn it red | C01 |
| **C03 Port and fake server** | `src/port/`, `src/fake/` | Typed functions (JSDoc) for `Session`, login, new password and logout, mailboxes and opened letters, sending, `Device`, files, news, and **joining, linking and recovery** (`/enrol/*`, `/link/*`, `/recovery/*`). The fake has the prototype's sample data. It is **strict**: refuses unknown members, more than 256 entries and requests above 1,048,576 bytes; can play a lost answer, `sending`, `unknown`, `deviceRevoked`, suspended, the three check stages, a used or expired invite, wrong digits, wrong words | Each function against the examples in `ui-endpoints.md`, and for the three new groups against SCR-070, SCR-071 and SCR-101; each refusal; each state. Proofs, nonces and tokens are below the port and are tested in the server repository (T51a to T51e) | Nothing |
| **C04 Frame of the interface** | `src/app/`, `src/style/`, `src/ui/`, `tools/build/` | The frame, navigation, themes, dialogs, fonts, scenes and films of the prototype as modules; one function that builds HTML and escapes by default. **Two builds:** the page, without the screens of C09, C10, C17 and C18, and the app, with all. The proposed policy of section d (v), **which lets our own fonts, pictures and films load** | Every font, picture and film loads under the policy and nothing from another host does; a scan finds no raw `innerHTML` outside one reviewed file; a scan of the page's build finds none of the app-only screens; keyboard walk | C01. The bundling tool: the CTO (section f) |
| **C05 Lists and folders** | `src/mail/list/` | D1, D3, D4 on the fake: lists, star, archive, trash, labels, many at once, empty, no connection. **Built, in review:** [status](status/C05.md) | A change made by "another device" appears; more than 256 at once is split; a refused change is put back | C03, C04 |
| **C06 Read a letter** (built, see `docs/status/C06.md`) | `src/mail/read/` | D2, D15: the three stages of checking, plain text, HTML in `<iframe sandbox="">`, attachments, remote pictures blocked | Hostile sample letters run nothing and fetch nothing; a letter that fails its check stays and says so | C03, C04 |
| **C07 Write and send** | `src/mail/write/` | D5 to D8 and N1: editor, attachments, send later, undo, local drafts, every state of D5, the courier's animation. "Send again" with its warning and a **new id**, never for `sending`, only for `unknown`, `failed` and `canceled`. After `undelivered` it goes **only to the recipients who did not get it, and only after the returned mail passed its check** | A lost answer never shows "not sent"; the animation's end never changes a state; "send again" needs a device that still has the letter; 101 recipients are refused | C03, C04; the design of "unknown" |
| **C08 Sign in and out** (built, in review: [status](status/C08.md)) | `src/account/session/` | D10: password, new password (app only), sign out, removed, suspended, no connection, wrong password | `deviceRevoked` deletes no key; the page's build has no new password | C03, C04 |
| **C09 Join** | `src/account/join/` | D11: invite, 24 words, sheet, typing them in again, password | Nothing is sent before the words are typed in correctly; the words are never stored or logged; a stop at each step can go on | C03, C04; a design. Source: SCR-070, SCR-101 |
| **C10 Devices and linking** | `src/account/devices/` | D13 without the lock: list, rename, remove, link with QR and six typed digits, both ends | Three wrong tries end the link; it ends after 15 minutes; a device cannot be added by one side alone | C03, C04; a design. Source: SCR-071 |
| **C11 Trial: the Mac shell** | `trials/shell/` | C04's frame in a Mac window, calling one function of a server crate. A report on: the key store; **how the app reaches the vault** and the pinned connection; that **all network goes through the Rust core** and the window connects nowhere; that the frame for mail cannot reach the bridge to Rust; the camera for QR codes, with a field to paste instead; size, start time, all licences, how much `unsafe` the connection code has. **And one phone target built and started,** or a plain "not proven" | The numbers and the commands that gave them | **Directly after C04**; the CTO's yes to try a toolkit |
| **C12 Trial: the crates in a browser** | `trials/wasm/` | `inkfold-wire` and `inkfold-crypto` **run** in a browser under the proposed policy, with the known answers that SCR-068 says are owed; an Ed25519 key that scripts cannot read, made, kept over a restart and used, and HKDF, in each browser we name; size | As C11 | The CTO's yes; shared with T51b (the login's time) and T51m, so that nothing is measured twice. **The page depends on it** |
| **C13 Look check** | `tools/look/` | **"Pixel to pixel" as a test.** New reference pictures as PNG from the pinned prototype (its 266 committed captures are JPEG and lose detail), with its own catalogue and steps: one pinned Chromium, fixed window sizes, a fixed clock, fonts loaded, the prototype's sample data. Films and the courier at fixed moments. The client's screens are captured the same way and compared. **A reviewed list of the screens that must differ,** each with its reason | In the same browser: no difference in the place and size of elements, and a share of differing pixels below a limit **set from a run of the prototype against itself**. One moved button must turn it red. **In the Mac shell and on phones text is drawn by another engine: there the claim is equal layout and equal styles,** not equal pixels | C01, C04 |
| **C14 News and alerts** | `src/mail/news/` | D9 while the client is open: new letters over the WebSocket's port calls, the notice, the list of notices, the arrival animation | A lost connection loses no change; no text of a letter in a system notice; an animation never stands for an arrival that did not happen | C03, C04, C05 |
| **C15 Settings, signature, lock** | `src/settings/` | C-d, C-e, the choices of C-f, the lock of D13, "storage used". Takes over the dialog "Your workspace" (action `profile`) from C08, which draws it with only "Sign out", "New password" and the platforms working | A locked app shows no subject and no sender; on the page nothing is written to `localStorage`; reduced motion stops every film | C03, C04 |
| **C16 Screens of the page only** | `src/web/` | Web login with the picture and with the twelve web words, "stay signed in" or "shared computer", web sessions and ending one, the signed-out states, SCR-082's texts under the login | The page never asks for the 24 words; "shared computer" leaves nothing stored | C03 with the calls `/web/*`, C04; a design. Source: SCR-082 |
| **C17 The app's side of the web** | `src/account/web/` | Switch web access on and off, confirm a login from its picture, make web words, SCR-082's texts | A picture that does not fit is refused; the warning is shown before access is switched on | C03 with the calls `/web/*`, C04; a design. Source: SCR-082 |
| **C18 Recovery** | `src/account/recover/` | D12: the 24 words and the sheet, the list of devices, what to revoke, a new password | Wrong words; an older list; a stop at each step; the words are never stored or logged | C03, C04; a design. Phase 2. Source: SCR-071 |

`/web/*` is a second pull request of C03's owner, after the first is merged.

**Order.** Today: C01 and C03. Then C02 and C04. Then **C11 directly after C04**, with C13 beside it; C12 as soon as the CTO agrees.
Then C05 to C08, C14 and C15 side by side in the browser; C09, C10, C16 and C17 when their design is there; C18 last.
This is more than two weeks' work if few agents are free (*judgment*); the order holds either way.

**After that:** the real core behind the port, one group of calls at a time, as T51b to T51q arrive. Cards for phases 3 to 6 are
written when the ideas in pull requests 233, 234 and 235 are decided.

### Third-party and artwork files in `assets/`

The CEO's answer on artwork and fonts: "yes use it please". So everything is imported. This table is a record, not a hold; it
goes into `ASSETS.md`.

| Files | Licence note in the folder | State |
|---|---|---|
| `inter-400.woff2`, `inter-500.woff2`, `inter-600.woff2` | `inter-OFL.txt`: SIL Open Font License 1.1 | Clear; ship the text with them |
| Symbols in `icons.js` (Lucide; the file is outside `assets/`) | `lucide-LICENSE.txt`: ISC, and MIT for the symbols from Feather | Clear; ship the text with them |
| `hand.ttf` (Handwritten Thin, by phitradesign) | `phitradesign-license.txt`: all rights reserved, with the author's note "free for commercial use" for the thin font | Used. **Risk, the CEO's:** the note is not a permission to pass the file on, and a public repository passes it on |
| `p0.webp` to `p11.webp` (portraits) | **None** | Used. **Risk, the CEO's:** they look like photographs of people, and nothing says where they come from |
| `kyoto` `lake` `moonlight` `sakura` (`.webp`); `spring` `summer` `autumn` `dusk` `night` `flight` `flight-day` `flight-night` (`.webp`, most with an `.mp4`) | **None** | Used |
| `luna` `mochi` `pip` `maple` `tsuru` `kura` `sumi` `letter` and the `portrait-…` files (`.webp`) | **None** | Used |
| `mist-192.png`, `mist-512.png`, `ori.svg`, `mark.svg`, `still.svg`, `fibers.svg` | **None** | Used |

The prototype's `SERVER-NOTES.md` speaks of "The website’s original artwork". No licence file covers it. Neither the server's
repository, nor the website's, nor this one has a licence of its own. All these files are already public in the website repository.

## f. Open points

### Answered by the CEO, 2026-12-30

| Question | The CEO's words | What the plan does |
|---|---|---|
| Artwork and fonts | "yes use it please", and later: "we wont to use everything from prototype including fonts, style colors, illustrations, animations everything pixel to pixel as is" | "Wont" is read as "want". Everything is imported and the look is not changed (C01, C13) |
| Which platform first | "yes lets start with mac", then "can we start with web app and then mac?" | Screens in the browser first, the Mac shell directly after |
| The web login's design | "keep with your original spec for security" | SCR-082 stands as accepted |
| How much of the prototype | "I want full fledged UI and supporting functionalities in the backend" | Every group has a phase (section c) |
| A paid cryptographer | "I dont want paid cryptographer's review. Fable should do it thoroughly." | No paid review; Fable 5.2 reviews |
| The licence of this repository: the same as the server's? | "yes match it" | **Still open:** the server repository has no licence file to match |

### Open, for the CEO

1. **The licence.** This repository follows the server's, and the server has none yet. The server's spec suggests
   "Apache-2.0 OR MIT for client-linked crates", unconfirmed. My recommendation: decide the server's, then copy it here.
2. **The texts that change** (table in section b). Please confirm them or strike them out.
3. **Codes and app passwords (N7, N8).** The screens stay in the plan. They conflict with the server's design: sign-in already
   needs the password and a key on the device, and no other mail program can open our encrypted mail. What should they do?
   My recommendation: show the member's devices there instead. You decide; nothing is removed before.
4. **The demo parts (C-g):** switching sample persons, previews of platforms, "install as a web app". My recommendation: keep them
   in the test build and not in what members get.
5. **Accounts and money for signed apps** (Apple's developer fee, stores, Windows signing). Nothing is needed for the first cards;
   needed before a member other than us installs the app.
6. **Two limits of phase 1:** drafts stay on one device, and "sent" is a copy to oneself. Acceptable until the server can store them?
7. **Does the first real install wait for the app,** or start with the command-line client as planned? My recommendation: do not wait.

### Open, for the CTO

1. The toolkit for the app, and `unsafe` in generated code (C11, C12): it needs an SCR in the server repository.
2. How this repository takes the server's crates. They are not published. My suggestion: a pinned git revision.
3. How `vault-core` gets the finished page, built here, into its own build, and which tool joins our modules into one
   `/app.js`. SCR-066 has no card for the build and allows no npm package. C04 needs the answer on the tool.
4. **Owed before the page card: the amendment of SCR-066** (section d, v): a closed list of asset paths, fonts and media from the
   page's own host, a caching rule for these files, the size cap. And whether the page may keep the companion and the list's width.
5. A type checker from npm, in CI only: yes or no.
6. **The wording of a condition.** There is no paid review; the review is by Fable 5.2. SCR-082 still says "No real mail on the page
   before the cryptographer's review", and `ui-endpoints.md` has a similar line. Those texts need new words.
7. Server points that block real letters: O-08 (how a device keeps the root key), O-10 (encrypted names), O-13 (the bytes
   that the edge's seal signs; answered by SCR-089, still named by T51), O-15 (the rest of the envelope), O-23 (what is inside a sent letter), O-24 (how a client learns the edge's seal key), T05d.
8. The encrypted store on the device: for drafts, search and "send again". No text designs it for the apps.
9. **SCR-003 and SCR-004 are not written, and T24e waits for both, so they are on the path to sending,** not only under N10 and
   N11. SCR-006 (drafts, sent copies) has no file either.
10. `docs/api/ui-endpoints.md` is older than SCR-070, SCR-071 and SCR-101 on joining, linking and recovery. Follow the
    SCRs; the document needs an update.
11. The order of T51b to T51q. Until T51n exists no member can get an account with this client.
12. Who enrols the members of the pilot. SCR-070 allows the command-line client, T51j lists "enrolment" under "Not in it",
    and I found no card that adds the command. The review proposes a small card for joining and linking there.

### Not checked

- Nothing was built or run. The prototype's scripts were read, not started, so whether its checks pass is unknown.
- Everything marked *recalled*: Tauri's abilities and licences, and the free tier of the CI provider.
- The prototype in a browser. I read its code, documents and a few screenshots.
- Where the pictures come from.
- Whether an exact picture comparison is stable: C13 measures it.
- The ideas in pull requests 233 to 235 are open; only their recommendations were read.
- Accessibility of the prototype beyond what its own files claim.
- Open pull requests of the server were read by title and state, not reviewed; they may change what section b says.
