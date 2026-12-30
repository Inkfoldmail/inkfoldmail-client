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

/** Draws one pane of the window. `draw()` returns the `<section class="… pane">` as markup, each time the frame draws. */
export function onPane(name, draw) {
  if (!PANES.includes(name)) throw new TypeError(`no pane ${name}`)
  add(panes, name, draw)
}

/**
 * Answers a button: `data-do="star:e5"` runs `star` with 'e5'. An open dialog closes first, unless `keep` is set.
 * Afterwards the frame draws again, unless a dialog is open.
 */
export const onAction = (name, run, { keep = false } = {}) => add(actions, name, { run, keep })

/** Answers a form by its `id`, with its fields as an object. The dialog stays open until `run` closes it. */
export const onSubmit = (id, run) => add(forms, id, run)

export const pane = name => panes.get(name)
export const actionFor = name => actions.get(name)
export const formFor = id => forms.get(id)
