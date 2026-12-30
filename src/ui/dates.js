// Days as the prototype writes them: '2026-04-08', in the member's own time zone.
const date = d => new Date(d + 'T12:00:00')
const iso = d => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-')

export const today = () => iso(new Date())
export const shift = (d, n) => { const t = date(d); t.setDate(t.getDate() + n); return iso(t) }
export const shiftMonth = (d, n) => { const t = date(d.slice(0, 8) + '01'); t.setMonth(t.getMonth() + n); return iso(t) }
export const fmt = (d, options = { weekday: 'short', month: 'short', day: 'numeric' }) => date(d).toLocaleDateString('en-US', options)
export const daynum = d => date(d).getDate()

/** The days of the month's sheet, from a Monday on: five weeks, or six where the month needs them. */
export function monthGrid(day) {
  const first = day.slice(0, 8) + '01', monday = shift(first, -((date(first).getDay() + 6) % 7))
  const days = Array.from({ length: 42 }, (_, i) => shift(monday, i))
  return days.slice(0, days[35].slice(0, 7) === day.slice(0, 7) ? 42 : 35)
}
