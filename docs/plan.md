# The client's build plan

Status: **proposed**, for the CEO and the CTO. State of the sources: 2026-12-30.

- "Server" is [Inkfoldmail/inkfoldmail](https://github.com/Inkfoldmail/inkfoldmail), read at `main` = `096d2ec`.
- "Prototype" is [`app-prototypes`](https://github.com/Inkfoldmail/website/tree/main/app-prototypes) of the website
  repository, read at `f6dc9db`.
- Paths such as `docs/api/ui-endpoints.md`, `spec/SPEC.md`, `scr/066…` and `plan/tasks/T51.md` are files of the
  server repository. An **SCR** is a numbered request there that settles a part of the design. "Accepted" means
  that the design is settled, not that it is built. A **card** (T51b) is one piece of server work, one pull request.
- Every claim is a source, or carries one of these words: **measured** (counted in the files for this plan),
  **judgment** (an opinion), **recalled** (from memory, to be checked before use), **open** (nobody has decided).

## a. Summary for the CEO

**What the first client is.** An app you install on a computer; I propose the Mac first. With it one member can
join with an invite, write down the 24 recovery words, sign in, read mail, write and send, see clearly when it is
unknown whether a letter went out (with "send again"), and add a second device. It looks like the prototype.

**Why an app and not the web page first.** The server's accepted design lets a web page only read and write mail.
A member cannot join, see the 24 words or add a device on a page, and an installed app has to confirm the first
login in each browser (or the member uses twelve special words made beforehand). So the page needs the app to
exist. The page comes second and uses the same screens.

**What is left out at first, and why.**
- Calendar, contacts, snooze, mail rules, app passwords, two-step codes and administrators for a single domain:
  the server's design has nothing for them. Each needs a decision and server work first.
- Ori's writing help: the server cannot read mail, so it could only run on the member's own device. Later.
- Drafts stay on the device where they were written. The server cannot store them yet.
- The administrator's screens: designed on the server, not built. Until then the operator uses the command line.
- The films and some paper scenes: they are looks, not function, and the web page as designed cannot play films.

**What it needs from the server that is not built yet.** Almost everything that a screen talks to. The server's own
document says: "No endpoint answers yet." Pieces are merged, but no screen of the prototype can work against the
real server today. We can still build the screens now, against a pretend server that follows the real one's rules.

**Main risks.**
1. *The screens are done before the server.* Then we have a good-looking app without mail. The first two weeks are
   chosen so that nothing in them is wasted if the server is late.
2. *The technique for the app is not proven.* Two short trials come early to find out (cards C11 and C12).
3. *A web page is weaker than an app.* Whoever controls the server that sends the page can change it and read the
   mail of members who use it. The server's design says so, and members must be told.
4. *No human cryptographer has reviewed the design,* and no screen may suggest otherwise.
5. *Pictures without a licence note.* This repository is public. Twelve portraits and most of the artwork have no
   file that says we may publish them.
6. *Some of the prototype's promises are wrong for our server,* for example a password reset by an emailed code.
   Those texts must be rewritten, not copied.

**What I need from you** is in section f. The first two questions are the licence and the pictures.

## b. The prototype's screens against the server

The prototype's catalogue (`qa/catalog.py`) lists 133 screens. They are grouped here; every key stands in exactly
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
| D2 | **Read a letter**: `letter` `photo` | One letter, its pictures, its thread | `Thread/get`, `/jmap/download/…`, then open and check on the device in three stages (`ui-endpoints.md` 10.7) | T05d, O-15, O-24, T51h |
| D3 | **Act on letters**: `actions` `bulk` | Archive, trash, star, mark read, many at once | `EncryptedEmail/set`, at most 256 entries. No permanent delete: offer Trash | T18b2c, T19a, T51f |
| D4 | **Folders and labels**: `add-label` `more-folders` | Make and pick labels | `Mailbox/get`, `/set`. A label is a mailbox with an encrypted name; at most 256 | T16c1 merged; T19a, O-10 |
| D5 | **Write and send**: `compose` `formatting` `reply` `forward` | The editor, recipients, send | `Key/get` for the submission key, `EmailSubmission/set`, `/get`; states `held`, `queued`, `sending`, `delivered`, `failed`, `canceled` (`ui-endpoints.md` 11.3), and `unknown` (SCR-005) | SCR-005, SCR-096; T24e, T25a, T51i; O-23 |
| D6 | **Attachments**: `attachments` | Add files to a letter | `/jmap/upload/{accountId}`; 72 MiB at most | Upload merged (T20c3); what is sealed: O-23 |
| D7 | **Send later**: `scheduled` | Letters that wait for an hour | `holdUntil`, at most 7 days ahead | As D5 |
| D8 | **Sent letters**: `sent` | What the member sent | The copy a member sends to oneself, filed only after its check | SCR-061 3.5; T25a, T51i; SCR-006 for real sent copies |
| D9 | **New mail and alerts**: `notification` `alerts` | A notice, a list of notices | `/jmap/ws` while open; `PushSubscription/set` and the push relay while closed. A push says only that there is a new message | SCR-077; T20c4, T26, T40 |
| D10 | **Sign in**: `login` | Address and password | `/auth/login/start`, `/finish`, `/auth/refresh`, `/auth/logout` | T22d4, T51b, T51c, T51d |
| D11 | **Join with an invite**: `registration` `ready` `accept` | From an invite to an open mailbox | `/enrol/password/start`, `/enrol/account`, `/enrol/activate` | SCR-070, SCR-101; T37e, T51n; O-08 |
| D12 | **Recovery**: `recovery` `reset` `recover-device` | A lost device or password | `/recovery/wrap`, `/recovery/password/start`, `/recovery/device`. **Only the 24 words help**, with the recovery sheet | SCR-071; T37g, T51p |
| D13 | **Devices and lock**: `keys` `link` `sessions` `security-center` `locked` | The member's devices, link a new one, remove one, lock the app | `Key/get`, `Device/get`, `/set`, `/revoke`; `/link/*` with a QR code and six digits. The lock itself is the client's | SCR-071, SCR-082; T37f, T47b, T51o |
| D14 | **Own addresses**: `personal` | The member's aliases; stop one | `Alias/get`, `Alias/set` (`state`, `encLabel`) | T47c |
| D15 | **Security of a letter**: `mail-security` `outgoing-security` | SPF, DKIM, DMARC, transport | The sealed result that the edge made; shown only after the check of D2 | T05d, O-24 |
| D16 | **Administrator, members**: `members` `quota` `invite` `pending` | List, invite, limit, suspend | `Account/get`, `/query`, `/set`, `/offboard`; `Invite/set` | SCR-070, SCR-073; T34b, T37e, T47a |
| D17 | **Administrator, domains list**: `domains` | The hosted domains | `Domain/get` | SCR-073; T34b |
| D18 | **Administrator, activity**: `audit` | Who did what | `AuditLog/query` | SCR-073; T34b |

### Nothing in the server's design

"Checked in" says where I looked. A state here means "I found nothing there", not "it is refused for ever".

| # | Group, with the catalogue's keys | What it shows | Checked in, and what is there instead |
|---|---|---|---|
| N1 | **Drafts**: `draft` `edit-draft` | Unfinished letters | `EncryptedEmail/import` answers `unknownMethod` until SCR-006 and SCR-007 (SCR-061 3.5). **First client: kept on this device only** |
| N2 | **Snooze**: `snooze` `snoozed` | A letter comes back later | No mention in `spec/`, `adr/`, `scr/061`. Could be local to a device (*judgment*) |
| N3 | **Calendar**: `calendar` `month` `quiet-day` `new-event` `event` `meeting` `recurrence` `series` `invitation` `rsvp` | A calendar, meetings, answers | CalDAV is a non-goal (spec B0.2); no store for events |
| N4 | **Contacts**: `contacts` `person` `new-contact` `contact-edit` `favorites` `transfer` | An address book | CardDAV is a non-goal (spec B0.2); no store for contacts |
| N5 | **Ori, writing and suggesting**: `ori` `thinking` `compose-ai` `ori-model` `ai-calendar` `ai-contact` | An assistant | Nothing. The server cannot read mail, so only a model on the device fits |
| N6 | **Rules and blocked senders**: `rules` `rule` `blocked` | Sort or block by itself | Spec B8 puts encrypted rules under "v1 or later"; no calls |
| N7 | **Codes**: `verify` `verify-mail` `two-step` | Six-digit codes by mail or app | Nothing. Sign-in is a password **and** a key that never leaves the device. Leave these screens out |
| N8 | **App passwords**: `token` | A password for another mail program | IMAP and POP3 are non-goals (spec B0.2), so there is nothing to use one with |
| N9 | **Encryption demo**: `security` `secure-compose` `sealed` `opened` | Seals a sample letter in one tab | A demo with its own cryptography. **Never to be reused**; the real thing is D2 and D5 |
| N10 | **Make or approve an alias**: `alias` `new-alias` `approval` `addresses` | Ask for and grant addresses | `Address/get`, `/set` answer `unknownMethod` until SCR-003, and no such file exists in the server repository |
| N11 | **Add and check a domain**: `new-domain` `dns` `timeout` | DNS records to set | `Domain/set` answers `unknownMethod` until SCR-003. The operator's `inkfoldmail doctor` is meant for DNS checks |
| N12 | **Administrators for one domain**: `admins` `grant` `scope` | Rights per domain | Roles are owner, admin and member for the **whole** install (SCR-073). Several domains are in scope (spec B0.1), administrators per domain are not |
| N13 | **Storage overview**: `storage` | Room given to members | No such call. A member's limits come with `Account/get`; how much a member uses is shown to no administrator (SCR-073). A member sees the own "storage used" with `Quota/get`: a line in the settings, new to the prototype |
| N14 | **Running the installation**: `overview` `system` `pairing` `protections` `flow` `arrival` `queue` `buffering` `backup` `setup` `server` `server-status` `protocols` | Health, pairing, queue, backup | `Install/get`, `/set` are names without a shape (O-31, SCR-033). The operator uses `inkfoldmail init`, `inkfoldmail doctor` and `inkfoldmail-admin` in a terminal |

### Client only

| # | Group, with the catalogue's keys | What it shows | Note |
|---|---|---|---|
| C-a | **Search**: `search` `tools` `no-results` | Find a letter | Server-side search is a non-goal. Needs an encrypted store on the device (**open**); until then only what is loaded |
| C-b | **Ori, finding**: `ori-find` `ori-results` `ori-recap` | Questions about own mail | Runs over the same local store. Later |
| C-c | **Several mailboxes in one app**: `accounts` `studio` `add-account` | Switch between accounts | Each is a separate sign-in. Later |
| C-d | **Signature**: `signature` | Text under a letter | On this device only: the server has no place for preferences |
| C-e | **Looks and settings**: `settings` `profile` `large` `handwriting` `dense` `empty` `drawer` | Theme, text size, spacing, empty states | Portraits and display name: no call found, so local |
| C-f | **Paper and seasons**: `send` `incoming` `friends` `paper-moments` `seasons` `summer` `autumn` `dusk` `night` | Animations and scenes | The prototype's own notes: "Never infer remote delivery from a finished animation." |
| C-g | **Demo parts**: `demo-users` `platforms` `devices` `install` | Switch sample persons, previews of platforms, install as a web app | Remove the first three. The web page as designed has no manifest and no service worker |

### Screens the server needs and the prototype does not have

These need a design first (the designer; cards C07 to C10 build plain versions with the prototype's parts):

1. The invite: scan or paste it, valid 24 hours, used once.
2. The 24 recovery words with the **recovery sheet**; the member types the words in again before anything is sent.
3. The six digits of a device link, typed on the old device.
4. The picture on the web page that an app scans to confirm a login.
5. "Unknown, send again": the CEO's words are "yes, clear "unknown" status with a "send again" button and a warning
   that it may arrive twice".
6. "Not checked yet" and "failed its check" for a letter. A letter that failed is shown as failed and never removed.
7. "This device was removed" (`deviceRevoked`; the client deletes no key), "account suspended", "no connection".

Texts that must change: "Password reset", "Demo code", "Delivered", and any text that calls the mail "end-to-end
encrypted" (`ui-endpoints.md`, line 55, forbids that phrase in the UI).

## c. Scope of the first client

**Proposed, for the CEO and the CTO.**

**In: mail for one member, from start to end, in one installed app** (macOS proposed), with the prototype's look:

1. Join with an invite; the 24 words and the sheet; sign in and out (D10, D11).
2. Folders and labels, lists, read, star, archive, trash (D1 to D4). HTML mail in an isolated frame, no remote pictures.
3. Write, reply, forward, attach, send, send later; undo; every state of D5, with "send again" where the server's table allows it (D5 to D8).
4. Drafts on this device only (N1), with a line that says so.
5. The member's devices, link a second one, remove one, lock, recover with the 24 words (D12, D13).
6. New mail while the app is open (the WebSocket half of D9).
7. Light and dark, text size, spacing, reduced motion, signature, the still scenes (C-d, C-e, part of C-f).

A second device needs a second installed app. With one platform that means a second Mac. SCR-071 also names the
command-line client as the other end, but the cards of that client (T51j, T51k) contain no command for linking.

**The first real install does not wait for this client by any text I found.** ADR-020 (proposed) runs the pilot
with the command-line client. That client may join by the design (SCR-070), but its cards leave joining out (section f). Whether it should wait is a question for the CEO (section f).

| Later phase | What | Waits for |
|---|---|---|
| 2 | The web page: read and write only | An app that can confirm a login (T51q); the cards of SCR-082 (none released); SCR-066's page rules; the ruling on real mail (section f) |
| 3 | Second native platform, then the others; push notices while closed | C11's result; builds for iOS, Android and Windows, which the server has nowhere yet (T51m); the push relay (T26, T40); accounts and money for signing |
| 4 | Administrator: members, invites, domains, activity (D16 to D18); own aliases (D14) | T34b, T37e, T47a, T47c |
| 5 | Search and Ori's finding, on the device (C-a, C-b) | A decision on the encrypted local store |
| 6 | Several mailboxes in one app (C-c); the animations of C-f | Phase 1 in daily use |
| Not planned | Calendar, contacts, rules, snooze, administrators per domain, approving aliases, writing help | A product decision by the CEO and CPO, then an SCR in the server repository |
| Not to be built | Codes, app passwords, encryption demo, persona switch | They contradict the server's design |

## d. Technical options

### (i) One code base, or five

| Option | For | Against |
|---|---|---|
| **A. One interface in web technology; in each native app a thin shell shows it and a Rust core does the work** | One set of screens; the prototype is already this; the web page comes from the same source | Depends on each system's web view; less native feel; the shell is a new dependency |
| B. Separate native apps | Best fit to each system | Five interfaces to write and test; the prototype's code is thrown away |
| C. Web page only | Smallest | Cannot do the scope: joining, words and linking are not allowed on the page (SCR-066, SCR-070, SCR-071, SCR-082) |

**Recommendation (judgment, medium confidence): A, macOS first**, because macOS is the only one of the five where
the server's shared crates are built and tested today. The shell to try first is Tauri (*recalled*: Rust core, system
web view, desktop and mobile). The server's texts choose no toolkit, and I could not check its licences.
**What would change it:** C11 fails on the key store, on the connection's pin or on isolating mail; or a licence in the
shell is outside the allowed set.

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

All eight are compiled for the browser's WebAssembly and for iOS in the server's CI, but never **run** there (SCR-068).

**Recommendation (judgment, high confidence): A.** JavaScript never makes a proof, a key or a ciphertext.
**What would change it:** T51b measures the login in WebAssembly, with this rule: "If one login needs more than 10 s
(*judgment*), stop and ask". That would put the page in doubt, not the native apps.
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

**Consequence:** the prototype's `localStorage` may keep looks (theme, list width) at most, and its offline mode
cannot come along. **What would change it:** only a new SCR.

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

**Conflict to settle before phase 2.** SCR-066 allows the page five files (`/`, `/app.js`, `/app.css`, `/app.wasm`,
`/icon.png`) and a policy that starts with `default-src 'none'`. It has no entry for fonts, media, a manifest or a worker.
So the prototype's fonts, films and offline mode do not load there. My reading: system fonts and a few small still
pictures on the page; the installed app may carry the fonts and scenes.

## e. Build cards for the first two weeks

**How the parts fit.** Screens call **one file, the port**: one function per server call, with the server's own names.
Behind the port is either the **fake server** (inside the page, sample letters, no cryptography) or, later, the
**real core** (`inkfold-client`). Screens never know which. This lets screens start now and keeps the real rules in Rust.

**Rules for every card.** One card, one branch, one pull request; never push to `main`. No personal name, real domain
or home path. No new dependency without the CTO. No secret in the repository. Demo identities use reserved names
(`.example`). Every screen works by keyboard and with reduced motion. A text never promises more than the server does.

| Card | Owns | What is done at the end | Its tests | Waits for |
|---|---|---|---|---|
| **C01 Import** | `prototype/`, `prototype/ASSETS.md` | The prototype's source, assets and checks, **byte for byte**, with their licence files and the source commit. Not `release/` and `screenshots/`: they are most of its 155 MB and can be rebuilt. `ASSETS.md` lists each asset, its licence file or "none" | A script compares each file's hash with the source commit; every asset has a line in `ASSETS.md` | Source, Inter and Lucide: nothing. **Assets without a licence note: the CEO's answer** (table below) |
| **C02 Build and checks in CI** | `.github/workflows/`, `tools/` | The prototype builds and its checks `tests/smoke.py` and `qa/end.py` run on each pull request, on the free tier. Versions pinned. Read the scripts before the first run | The workflow itself; one broken line on a trial branch must turn it red | C01. If the artwork is held back, the workflow takes it from the public website repository at the pinned commit |
| **C03 Port and fake server** | `src/port/`, `src/fake/` | Typed functions (JSDoc) for `Session`, login and logout, the mailbox and letter calls, sending, `Device`, upload, download, news. A **strict** fake: refuses unknown members, more than 256 entries and requests above 1,048,576 bytes; can play a lost answer, `sending`, `unknown`, `deviceRevoked`, suspended, failed check | Each function against the examples in `ui-endpoints.md`; each refusal; each state. Proofs, nonces and tokens are below the port and are tested in the server repository (T51a to T51e), not here | Nothing |
| **C04 Shell of the interface** | `src/app/`, `src/style/`, `src/ui/` | The frame, navigation, themes and dialogs of the prototype as modules. Persona switch, sample codes and the encryption demo are gone. SCR-066's policy is on from the first day | Screens open without a policy error; a scan finds no raw `innerHTML` outside one reviewed file; keyboard walk | C01 |
| **C05 Lists and folders** | `src/mail/list/` | D1, D3, D4 on the fake: lists, star, archive, trash, labels, many at once, empty, no connection | A change made by "another device" appears; more than 256 at once is split; a refused change is put back | C03, C04 |
| **C06 Read a letter** | `src/mail/read/` | D2, D15: the three stages of checking, plain text, HTML in `<iframe sandbox="">`, attachments, remote pictures blocked | Hostile sample letters run nothing and fetch nothing; a letter that fails its check stays and says so | C03, C04 |
| **C07 Write and send** | `src/mail/write/` | D5 to D8 and N1: editor, attachments, send later, undo, local drafts, every state of D5, "send again" with its warning and a **new id**. Never "send again" for `sending`, only for `unknown`, `failed` and `canceled` | A lost answer never shows "not sent"; "send again" needs a device that still has the letter; 101 recipients are refused | C03, C04; the text and design of "unknown" |
| **C08 Sign in and out** | `src/account/session/` | D10: password, new password, lock, sign out, removed, suspended, no connection, wrong password | `deviceRevoked` deletes no key; a locked app shows no subject | C03, C04 |
| **C09 Join and recover** | `src/account/join/`, `src/account/recover/` | D11, D12: invite, 24 words, sheet, typing them in again, password, recovery | Nothing is sent before the words are typed in correctly; the words are never stored or logged; a stop at each step can go on | C03, C04; a design; SCR-070, SCR-071, SCR-101 as the source |
| **C10 Devices and linking** | `src/account/devices/` | D13: list, remove, link with QR and six digits, both ends | Three wrong tries end the link; it ends after 15 minutes; a device cannot be added by one side alone | C03, C04; a design |
| **C11 Trial: the app on macOS** | `trials/shell/` | A report in the pull request, not a product: a window with C04's shell calls one function of a server crate; the key store, the pinned connection, the frame for mail, size, start time, all licences, and how much `unsafe` the connection code has | The numbers and the commands that gave them | The CTO's yes to try a toolkit. C04 is useful, not needed |
| **C12 Trial: the crates in a browser** | `trials/wasm/` | The same for WebAssembly: one function of `inkfold-wire` and one of `inkfold-crypto` **run** in a browser under SCR-066's policy; size | As C11 | The CTO; to be shared with T51b so that the login is measured once |

Order: C01 and C03 at once; then C02 and C04; then C05 to C10 side by side; C11 and C12 as soon as the CTO agrees.
Two weeks is a target, not a promise (*judgment*).

**After that:** the real core behind the port, one group of calls at a time, as T51b to T51p arrive.

### Third-party and artwork files in `assets/`

| Files | Licence note in the folder | State |
|---|---|---|
| `inter-400.woff2`, `inter-500.woff2`, `inter-600.woff2` | `inter-OFL.txt`: SIL Open Font License 1.1 | Fine; ship the text with them |
| Symbols in `icons.js` (Lucide; the file is outside `assets/`) | `lucide-LICENSE.txt`: ISC, and MIT for the symbols from Feather | Fine; ship the text with them |
| `hand.ttf` (Handwritten Thin, by phitradesign) | `phitradesign-license.txt`: all rights reserved, with the author's note "free for commercial use" for the thin font | **Open, for the CEO:** nothing says that we may pass the file on |
| `p0.webp` to `p11.webp` (portraits of people) | **None** | **Open, for the CEO:** where they come from, whether they show real people, and may we publish them |
| `kyoto` `lake` `moonlight` `sakura` (`.webp`); `spring` `summer` `autumn` `dusk` `night` `flight` `flight-day` `flight-night` (`.webp`, most with an `.mp4`) | **None** | **Open, for the CEO** |
| `luna` `mochi` `pip` `maple` `tsuru` `kura` `sumi` `letter` and the `portrait-…` files (`.webp`) | **None** | **Open, for the CEO** |
| `mist-192.png`, `mist-512.png`, `ori.svg`, `mark.svg`, `still.svg`, `fibers.svg` | **None** | **Open, for the CEO** |

The prototype's `SERVER-NOTES.md` speaks of "The website’s original artwork". No licence file covers them, and none of the three
repositories has a licence of its own. They are already public in the website repository.

## f. Open points

### Open, for the CEO

1. **The licence of this repository.** The server's spec suggests "Apache-2.0 OR MIT for client-linked crates", still
   unconfirmed. My recommendation: decide it for the server and this repository together, before outsiders contribute.
2. **The pictures and the handwriting font.** Who made them, and may this public repository hold them? Without an
   answer, C01 leaves them out. My recommendation: drop the font and the twelve portraits (initials instead), and
   confirm the rest as ours.
3. **Mac first?** And does the first real install wait for the app, or start with the command-line client as planned?
   My recommendation: Mac first, and do not wait.
4. **Accounts and money for signed apps** (Apple's developer fee, stores, Windows signing). Nothing needed for the first two
   weeks; needed before a member other than us installs the app.
5. **Calendar, contacts, snooze, rules, administrators per domain:** wanted later or not? Each is new server design.
6. **Two limits of the first client:** drafts stay on one device, and "sent" is a copy to oneself. Acceptable?

### Open, for the CTO

1. The toolkit for the app, and `unsafe` in generated code (C11, C12): it needs an SCR in the server repository.
2. How this repository takes the server's crates. They are not published. My suggestion: a pinned git revision.
3. How `vault-core` gets the finished page, built here, into its own build. SCR-066 has no card for the build.
4. The page's five files and its policy against the prototype's fonts, films and offline mode (section d, v).
5. A type checker from npm, in CI only: yes or no.
6. **Real mail on the page.** SCR-082 says "No real mail on the page before the cryptographer's review". The CEO has since
   decided against a paid review (open pull request 230). What replaces that condition needs a ruling.
7. Server points that block real letters: O-08 (how a device keeps the root key), O-10 (encrypted names), O-15 (the rest
   of the envelope), O-23 (what is inside a sent letter), O-24 (how a client learns the edge's seal key), T05d.
8. The encrypted store on the device: for drafts, search and "send again". No text designs it for the apps.
9. SCR-003 is named by SCR-073, and no such file exists. N10 and N11 depend on it.
10. `docs/api/ui-endpoints.md` is older than SCR-070, SCR-071 and SCR-101 on joining, linking and recovery. Follow the
    SCRs; the document needs an update.
11. The order of T51b to T51q. Until T51n exists no member can get an account with this client.
12. Who enrols the members of the pilot. SCR-070 allows the command-line client, T51j lists "enrolment" under "Not in it",
    and I found no card that adds the command.

### Not checked

- Nothing was built or run. The prototype's scripts were read, not started, so whether its checks pass is unknown.
- Everything marked *recalled*: Tauri's abilities and licences, and the free tier of the CI provider.
- The prototype in a browser. I read its code, documents and a few screenshots.
- Where the pictures come from.
- Accessibility of the prototype beyond what its own files claim.
- Open pull requests of the server were read by title and state, not reviewed; they may change what section b says.
