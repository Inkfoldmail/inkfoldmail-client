/**
 * What the frame shows. Screens read `state`, and only `change` changes it: the object itself is frozen.
 * A screen keeps what only it needs in its own folder.
 */
export let state = Object.freeze({
  platform: 'web',
  view: 'mail',
  /** `Inbox`, `Starred` and so on, or the id of a label; for the contacts `all` or `fav`. */
  folder: 'Inbox',
  query: '',
  day: '',
  /** On a narrow window: whether the letter or the person is open instead of the list. */
  detail: false,
  foldersOpen: false,
  /** The member, from `sessionGet`. */
  me: { name: '', address: '' },
  /** From `mailboxGet`; the ones without a role are the labels. */
  mailboxes: [],
  /** The numbers beside the folders, by their name. */
  counts: {},
  /** The paper friend of the empty places. */
  friend: 'mochi',
  // The looks. Settings (C15) switches all but `dark`.
  dark: false, large: false, dense: false, handwriting: false, flights: true,
})

export function change(patch) {
  for (const key of Object.keys(patch)) if (!Object.hasOwn(state, key)) throw new TypeError(`no ${key} in the state`)
  state = Object.freeze({ ...state, ...patch })
}
