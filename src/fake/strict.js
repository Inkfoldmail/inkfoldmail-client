// The fake's strict reader, and the forms of ids and states (SCR-053). Runs in a page: nothing here is Node's own.
import { LIMITS, PortError } from '../port/port.js'

export const bytes = text => new TextEncoder().encode(text).length

const isObject = v => Object.prototype.toString.call(v) === '[object Object]'
const invalid = () => { throw new PortError('invalidArguments') }

/** Reads an object: each member of `required`, perhaps those of `optional`, and no other. A rule says whether a value fits. */
export function members(value, required, optional = {}) {
  if (!isObject(value)) invalid()
  for (const name of Object.keys(required)) if (!Object.hasOwn(value, name)) invalid()
  for (const name of Object.keys(value)) {
    const rule = Object.hasOwn(required, name) ? required[name] : Object.hasOwn(optional, name) ? optional[name] : null
    if (!rule || !rule(value[name])) invalid()
  }
  return true
}

export const object = (required, optional) => v => members(v, required, optional)
export const orNull = rule => v => v === null || rule(v)
export const list = (rule, min = 0, max = Infinity) => v => Array.isArray(v) && v.length >= min && v.length <= max && v.every(x => rule(x))
export const map = (key, rule) => v => isObject(v) && Object.entries(v).every(([k, x]) => key(k) && rule(x))
export const text = (min, max = Infinity) => v => typeof v === 'string' && bytes(v) >= min && bytes(v) <= max
export const integer = (min, max = Number.MAX_SAFE_INTEGER) => v => Number.isSafeInteger(v) && !Object.is(v, -0) && v >= min && v <= max
export const bool = v => typeof v === 'boolean'
export const matches = pattern => v => typeof v === 'string' && pattern.test(v)
export const oneOf = (...values) => v => values.includes(v)

export const hexId = matches(/^[0-9a-f]{32}$/)
export const createKey = matches(/^[A-Za-z0-9_-]{1,255}$/)

// shortcut: numbers above 2^53 - 1 are refused, where the server goes to 2^63 - 1; the fake never makes one.
export const numbered = letter => v =>
  matches(new RegExp(`^${letter}(0|[1-9A-V][0-9A-V]*)$`))(v) && integer(letter === 's' ? 0 : 1)(numberOf(v))
export const numberOf = id => parseInt(id.slice(1), 32)
export const idOf = (letter, n) => letter + n.toString(32).toUpperCase()

/** More than 256 entries is an answer of its own and comes before the shape (SCR-061, 1.7). */
export function atMostEntries(...values) {
  const count = v => Array.isArray(v) ? v.length : isObject(v) ? Object.keys(v).length : 0
  if (values.reduce((sum, v) => sum + count(v), 0) > LIMITS.entries) throw new PortError('requestTooLarge')
}
