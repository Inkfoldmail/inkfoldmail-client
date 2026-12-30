// The app's page of signing in. A password lives in the field until the button is pressed, then only in the call.
import { html } from '../../../ui/html.js'
import { btn, field, submit } from '../../../ui/parts.js'
import { onAction, onSubmit, refused } from '../../../app/registry.js'
import { block, cover, enter, port, say } from '../session.js'
import { reason } from '../texts.js'

onAction('signIn', () => cover('signedOut', 'Welcome back', 'Sign in to your self-hosted mailbox.', html`<form autocomplete="off" id="signInForm">${
  field('Password', 'password', '', 'password', html`required autocomplete="off"`)}${submit('Sign in')}</form>
  <div class="authLinks">${btn('recover', 'Recover access', 'textlink')}${btn('join', 'Create account', 'textlink')}</div>`), { keep: true })

/** A refusal of a password that the form itself cannot answer: trying the password again does not help. */
export function turnedAway(error) {
  if (!['keyNotAccepted', 'forbidden'].includes(error.type)) return refused(error)
  block(error)
  return true
}

onSubmit('signInForm', async ({ password }, form) => {
  form.reset()
  say(form, 'Signing in…', 'status')
  try { await port.login({ password }) } catch (e) {
    if (turnedAway(e)) return
    say(form, reason(e))
    return form.elements.password.focus({ preventScroll: true })
  }
  await enter()
})
