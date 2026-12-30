const HOUR = 3_600_000, DAY = 24 * HOUR
const noon = time => new Date(time).setHours(12, 0, 0, 0)
const clock = (time, options) => new Date(time).toLocaleTimeString('en-US', options).replace('\u202f', ' ')

/**
 * When a letter came, as the prototype writes it: `10:42 AM`, `Yesterday`, `Apr 6`. The server knows the hour only. The minutes are the
 * sender's claim, so they count only where they lie in that hour or the one before; else the hour stands alone: `10 AM`.
 */
export function stamp({ receivedHour, date }, now = Date.now()) {
  const came = receivedHour * HOUR, sent = date === null ? NaN : date * 1000
  const days = Math.round((noon(now) - noon(came)) / DAY)
  if (days === 1) return 'Yesterday'
  if (days !== 0) {
    const sameYear = new Date(came).getFullYear() === new Date(now).getFullYear()
    return new Date(came).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) })
  }
  return sent >= came - HOUR && sent < came + HOUR ? clock(sent, { hour: 'numeric', minute: '2-digit' }) : clock(came, { hour: 'numeric' })
}
