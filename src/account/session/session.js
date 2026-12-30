// Signing out, and the pages that cover the window when no mailbox is open: signed out, removed, suspended, no connection.
// In both builds. The password is in `app/`, which the page's build does not have.
import { html } from '../../ui/html.js'
import { callout, illustration, option, submit } from '../../ui/parts.js'
import { close, dialogOpen, land, show, showGate, toast } from '../../ui/dialog.js'
import { platformIcon, platforms, render } from '../../app/frame.js'
import { loadNavigation } from '../../app/main.js'
import { actionFor, onAction, onRefused, onStart, onSubmit, refused } from '../../app/registry.js'
import { forget, state } from '../../app/state.js'
import { page, reason } from './texts.js'

/** @type {import('../../port/port.js').Port} */
export let port
onStart(given => { port = given })

let shown = ''

/** Covers the window. `content` is what stands below the text. */
export function cover(type, title, text, content) {
  if (dialogOpen() === 'flight') land() // its end would close this page
  shown = type
  showGate(title, text, content, state.dark)
  document.querySelector('.gate form :is(input,button)')?.focus({ preventScroll: true })
}

/** The page of one refusal. After a removed device nothing of the member stays in the window, and no call is made. */
export function block(error) {
  if (error.type === 'deviceRevoked') end()
  cover(error.type, ...page(error), html`<form id="againForm">${submit('Try again')}</form>`)
}

function end() {
  forget()
  render()
}

/** The page of signing in: C08's in the app, C16's on the page. Until that is built, the page says so. */
function signIn() {
  end()
  const own = actionFor('signIn')
  if (own) own.run()
  else cover('signedOut', 'Welcome back', 'Sign in to your self-hosted mailbox.', illustration('Not built yet', 'This screen comes with a later card.', state.friend))
}

onRefused((error, opening) => {
  // Several calls are often refused at once. The second refusal must not empty the field in which the member types.
  if (!opening && dialogOpen() === 'gate' && shown === error.type) return true
  if (['signedOut', 'keysChanged'].includes(error.type)) signIn()
  else if ((opening && error.name === 'PortError') || ['deviceRevoked', 'accountSuspended'].includes(error.type)) block(error)
  else return false
  if (dialogOpen() === 'gate') shown = error.type
  return true
})

/** Loads the mailbox and shows it, or the reason why not. It closes the page that asked for it, not one that came meanwhile. */
export async function enter() {
  const asked = document.querySelector('.gate')
  try { await loadNavigation(port) } catch (e) {
    if (refused(e, true)) return
    toast('Your folders could not be loaded')
  }
  if (asked?.isConnected) close()
}

/** Says something in a form, above its last row. It goes when the form says the next thing. */
export function say(form, text, role = 'alert') {
  if (!form.isConnected) return
  form.querySelector('[role=alert],[role=status]')?.remove()
  const line = document.createElement('small')
  line.setAttribute('role', role)
  line.textContent = text
  if (role === 'alert') line.className = 'error'
  form.lastElementChild.before(line)
}

onSubmit('againForm', (_, form) => {
  say(form, 'Asking the server…', 'status')
  return enter()
})

/** Rows of the workspace that only the app has. */
export const appRows = []

// The prototype's dialog. C15 (settings) takes it over; until then it is the way to "Sign out".
onAction('profile', () => show('Your workspace', html`${callout(state.me.name, state.me.address)}${option('personas', 'users-round', 'Switch demo user')}${
  option('office:personal', 'tag', 'My addresses')}${option('office:devices', 'lock-keyhole', 'Devices & keys')}${appRows.map(row => option(...row))}${
  option('settings', 'settings', 'Settings')}${option('platforms', platformIcon(state.platform), 'Platform · ' + platforms[state.platform])}${
  option('tour', 'sparkles', 'Review the animations')}${option('signOut', 'circle-user-round', 'Sign out')}`))

async function signOut() {
  try { await port.logout() } catch (e) {
    // The session is open, or nobody knows. So the mailbox stays, and the member decides about the next try.
    if (refused(e)) {
      if (e.type === 'accountSuspended') say(document.querySelector('#againForm'), 'You are still signed in.')
      return
    }
    const text = e.type === 'notKnown' ? 'The server did not answer. We do not know whether you are signed out.' : `You are still signed in. ${reason(e)}`
    return toast(text, signOut, 12000, 'Try again')
  }
  signIn()
}
onAction('signOut', signOut)
