import { parseDate } from './board'
import type { Task } from './types'

/** Attributes in the order the detail view lists them; anything else follows, sorted. */
const ORDER = [
  'status',
  'project',
  'priority',
  'tags',
  'due',
  'wait',
  'scheduled',
  'start',
  'end',
  'entry',
  'modified',
  'depends',
  'recur',
  'until',
  'parent',
]

/** Shown elsewhere in the detail view (header, body, annotations). */
const SKIP = new Set(['description', 'uuid', 'id', 'annotations'])

const DATES = new Set(['due', 'wait', 'scheduled', 'start', 'end', 'entry', 'modified', 'until'])

export type Row = { name: string; value: string }

/** Every attribute of a task as `name` / display value, in a stable order. */
export function detailRows(task: Task): Row[] {
  const fields = task as unknown as Record<string, unknown>
  const names = Object.keys(fields).filter((k) => !SKIP.has(k) && fields[k] !== undefined)
  names.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
  return names.map((name) => ({ name, value: display(name, fields[name]) }))
}

function rank(name: string) {
  const i = ORDER.indexOf(name)
  return i === -1 ? ORDER.length : i
}

function display(name: string, value: unknown): string {
  if (name === 'tags' && Array.isArray(value)) return value.map((t) => `+${t}`).join(' ')
  if (Array.isArray(value)) return value.join(' ')
  if (typeof value === 'string' && DATES.has(name)) return formatDateTime(value)
  return String(value)
}

/** `YYYYMMDDTHHMMSSZ` → local `YYYY-MM-DD HH:MM`. */
export function formatDateTime(value: string): string {
  const d = parseDate(value)
  if (!d) return value
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** A short, stable way to name a task on the command line: `task <first 8 of the uuid>`. */
export const taskRef = (task: Task) => `task ${task.uuid.slice(0, 8)}`
