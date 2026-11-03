import type { Task } from './types'

/**
 * Attributes Taskwarrior defines itself (and `task export` prints). Any
 * other one in an export is a user-defined attribute (UDA, `uda.<name>.*` in
 * `.taskrc`).
 */
const BUILT_IN = new Set([
  'id',
  'uuid',
  'description',
  'status',
  'entry',
  'modified',
  'start',
  'end',
  'wait',
  'due',
  'scheduled',
  'until',
  'project',
  'priority',
  'tags',
  'annotations',
  'depends',
  'recur',
  'parent',
  'imask',
  'mask',
  'rtype',
  'template',
  'last',
  'urgency',
])

const fieldsOf = (task: Task) => task as unknown as Record<string, unknown>

/** A task's UDAs with a value, as name → value, by name. */
export function udasOf(task: Task): [string, string][] {
  return Object.entries(fieldsOf(task))
    .filter(([k, v]) => !BUILT_IN.has(k) && typeof v === 'string' && v !== '')
    .map(([k, v]) => [k, v as string] as [string, string])
    .sort(([a], [b]) => a.localeCompare(b))
}

/** One UDA's value on a task, if it has one. */
export function udaOf(task: Task, name: string): string | undefined {
  if (BUILT_IN.has(name)) return undefined
  const value = fieldsOf(task)[name]
  return typeof value === 'string' && value !== '' ? value : undefined
}

/** The UDA names on the tasks, sorted: the attribute board's choices. */
export function udaNames(tasks: Task[]): string[] {
  return [...new Set(tasks.flatMap((t) => udasOf(t).map(([k]) => k)))].sort()
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Descriptions by uuid, to show a value that points at a task as that task. */
export type Titles = ReadonlyMap<string, string>

/** The task a value names (a uuid of a known task), or undefined. */
export function titleOf(value: string, titles: Titles): string | undefined {
  return UUID.test(value) ? titles.get(value.toLowerCase()) : undefined
}
