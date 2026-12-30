// A new password, only in the app (SCR-082). The server takes one only right after a login, so the old password is asked for.
import { html } from '../../../ui/html.js'
import { field, submit } from '../../../ui/parts.js'
import { close, show, toast } from '../../../ui/dialog.js'
import { onAction, onSubmit } from '../../../app/registry.js'
import { LIMITS } from '../../../port/port.js'
import { appRows, port, say } from '../session.js'
import { reason } from '../texts.js'
import { turnedAway } from './sign-in.js'

const secret = (title, name) => field(title, name, '', 'password', html`required autocomplete="off"`)

appRows.push(['newPassword', 'shield-check', 'New password'])
onAction('newPassword', () => show('New password', html`<form autocomplete="off" id="newPasswordForm">${secret('Current password', 'current')}${
  secret('New password', 'fresh')}${secret('New password again', 'again')}<div class="foot">${submit('Change password')}</div></form>`))

onSubmit('newPasswordForm', async ({ current, fresh, again }, form) => {
  form.reset()
  const fail = text => {
    if (!form.isConnected) return toast(text, null, 12000) // the member closed the dialog while the call ran
    say(form, text)
    form.elements.current.focus({ preventScroll: true })
  }
  if (fresh !== again) return fail('The two new passwords are not the same.')
  say(form, 'Changing the password…', 'status')
  try { await port.login({ password: current }) } catch (e) {
    return turnedAway(e) || fail(e.type === 'wrongPassword' ? 'The current password is wrong.' : `Your password has not changed. ${reason(e)}`)
  }
  try { await port.passwordSet({ newPassword: fresh }) } catch (e) {
    if (e.type === 'notKnown') return fail('The server did not answer. We do not know yet whether the password changed. Sign in with the new one, and if that is wrong, with the old one.')
    if (e.type === 'weakPassword') return fail(`This password is too weak. It also opens your mail in the browser, so it needs at least ${LIMITS.webPasswordChars} characters and must not be a common one.`)
    return turnedAway(e) || fail(`Your password has not changed. ${reason(e)}`)
  }
  if (form.isConnected) close()
  toast('Your password has changed')
})
