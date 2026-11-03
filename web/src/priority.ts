import type { Task } from './types'

/** The key of tasks without a priority. */
export const NO_PRIORITY = '-'

/** The priority filter's toggles, in Taskwarrior's order; none last. */
export const PRIORITY_CHIPS: { key: string; label: string; title: string }[] = [
  { key: 'H', label: 'H', title: 'priority:H' },
  { key: 'M', label: 'M', title: 'priority:M' },
  { key: 'L', label: 'L', title: 'priority:L' },
  { key: NO_PRIORITY, label: '·', title: 'no priority' },
]

const ALL_KEYS = PRIORITY_CHIPS.map((c) => c.key)

/** A task's priority key ('H', 'M', 'L'), or NO_PRIORITY (also for values outside H/M/L). */
export function priorityKeyOf(task: Task): string {
  const p = task.priority
  return p && ALL_KEYS.includes(p) ? p : NO_PRIORITY
}

/**
 * The priorities shown, from the page's query (`?pri=HM-`: keys, none as
 * `-`). No parameter, or an empty one, shows all; unknown characters are
 * dropped.
 */
export function prioritiesFromQuery(search: string): Set<string> {
  const raw = new URLSearchParams(search).get('pri')
  if (!raw) return new Set(ALL_KEYS)
  const keys = [...raw].filter((k) => ALL_KEYS.includes(k))
  return new Set(keys.length > 0 ? keys : ALL_KEYS)
}

/** The query parameter for a set of shown priorities: '' when all are shown. */
export function paramFromPriorities(shown: Set<string>): string {
  if (ALL_KEYS.every((k) => shown.has(k))) return ''
  return `pri=${ALL_KEYS.filter((k) => shown.has(k)).join('')}`
}
