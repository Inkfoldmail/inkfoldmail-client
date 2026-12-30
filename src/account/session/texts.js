// What the screens of signing in and out say about a refusal. Only what the port reports: never a guess at the reason.
const count = (n, unit) => `${n} ${unit}${n === 1 ? '' : 's'}`

/** The wait that the server asked for, to the second: "2 minutes 5 seconds". Empty for what is no whole number of seconds up to a day. */
export function wait(seconds) {
  if (!Number.isInteger(seconds) || seconds < 0 || seconds > 86_400) return ''
  const minutes = Math.floor(seconds / 60), rest = seconds % 60
  return [minutes > 0 && count(minutes, 'minute'), (rest > 0 || !minutes) && count(rest, 'second')].filter(Boolean).join(' ')
}

/** One line for a form. */
export function reason({ type, retryAfter }) {
  switch (type) {
    case 'wrongPassword': return 'Wrong password. Try again.'
    case 'rateLimit': return `Too many attempts. Try again ${wait(retryAfter) ? 'in ' + wait(retryAfter) : 'later'}.`
    case 'notKnown': return 'The server did not answer. Try again.'
    case 'serverUnavailable': return 'The server is not available right now. Try again later.'
    case 'loginFailed': case 'passwordLoginNeeded': return 'The sign-in did not finish. Type your password again.'
    default: return 'The server could not do this. Try again.'
  }
}

/** The title and the text of the page that covers the window. */
export function page(error) {
  switch (error.type) {
    case 'deviceRevoked': return ['This device was removed', 'The server says that this device was removed from the account. The keys on it were not deleted.']
    case 'accountSuspended': return ['Account suspended', 'The server says that this account is suspended. Typing the password again does not help.']
    case 'forbidden': return ['Account not active', 'The server says that this account is not active. Typing the password again does not help.']
    case 'keyNotAccepted': return ['This device is not accepted', 'The server does not accept this device, and does not say why. The keys on it were not deleted.']
    case 'notKnown': return ['No connection', 'The server did not answer. Check your connection and try again.']
    case 'rateLimit': return ['Please wait', reason(error)]
    default: return ['Your mailbox did not open', reason(error)]
  }
}
