/**
 * Where a card registers its screen. Its module calls these when it is loaded, and `cards.js` (or `cards-app.js`) loads it.
 * Two cards cannot take the same place.
 */
const PANES = ['mail.list', 'mail.page', 'calendar.page', 'contacts.list', 'contacts.page']
const panes = new Map(), actions = new Map(), forms = new Map()

function add(map, key, value) {
  if (map.has(key)) throw new TypeError(`${key} is taken`)
  map.set(key, value)
}

/**
 * Draws one pane of the window. `draw()` returns the `<section class="… pane">` as markup, each time the frame draws.
 * `mail.list:Drafts` is the pane of that folder alone and goes before `mail.list`, but not for a search. If it returns `null`,
 * `mail.list` draws.
 */
export function onPane(name, draw) {
  if (!PANES.includes(name.split(':')[0])) throw new TypeError(`no pane ${name}`)
  add(panes, name, draw)
}

/**
 * Answers a button: `data-do="star:e5"` runs `star` with 'e5'. An open dialog closes first, unless `keep` is set.
 * Afterwards the frame draws again, unless a dialog is open.
 */
export const onAction = (name, run, { keep = false } = {}) => add(actions, name, { run, keep })

/** Answers a form by its `id`, with its fields as an object. The dialog stays open until `run` closes it. */
export const onSubmit = (id, run) => add(forms, id, run)

const starts = []

/** Hands the port to a card, once, before the first folders are loaded. */
export const onStart = run => starts.push(run)

let answer = null

/** One card (C08) shows a refusal that ends every screen, as a page over the whole window. */
export function onRefused(run) {
  if (answer) throw new TypeError('onRefused is taken')
  answer = run
}

/**
 * A screen asks this first when a call of the port threw. `true`: the window shows it already (signed out, removed, suspended), so say
 * nothing more. `opening` only where the whole mailbox did not open: then every refusal is shown.
 */
export const refused = (error, opening = false) => answer?.(error, opening) ?? false

export const startAll = port => { for (const run of starts) run(port) }
export const pane = name => panes.get(name)
/** What the panes of a folder draw: its own one first, then the general one. Nothing if no card draws here yet. */
export const drawPane = (name, { folder, query }) => !query && pane(`${name}:${folder}`)?.() || pane(name)?.()
export const actionFor = name => actions.get(name)
export const formFor = id => forms.get(id)
