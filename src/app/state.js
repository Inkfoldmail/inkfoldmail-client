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
  /** The id of the open letter, or `null`. The action `read` sets it. */
  letter: null,
  day: '',
  /** What a list shows of its letters: all (an empty text), `unread` or `starred`. */
  only: '',
  /** The ids of the letters in the list, in its order. */
  list: Object.freeze([]),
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

const first = state, looks = ['platform', 'day', 'friend', 'dark', 'large', 'dense', 'handwriting', 'flights'], forgetters = []

/** A card drops here what it holds of the member outside of `state`: letters, people, sockets. It runs when the session has ended. */
export const onForget = run => forgetters.push(run)

/** Goes up when the session has ended. An answer to a call from before belongs to nobody: compare, and drop it. */
export let visit = 0

/** The session has ended: only the looks stay. Every card is told, also after one that throws; the first error is reported afterwards. */
export function forget() {
  visit++
  change(Object.fromEntries(Object.entries(first).filter(([key]) => !looks.includes(key))))
  const errors = []
  for (const run of forgetters) try { run() } catch (e) { errors.push(e) }
  if (errors.length) queueMicrotask(() => { throw errors[0] })
}
