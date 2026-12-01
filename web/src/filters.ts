import {
  allStatusOf,
  isOverdue,
  parseDate,
  type AllStatus,
  type GroupBy,
  type SortBy,
} from './board'
import type { Task } from './types'

type Chip<K extends string> = { key: K; label: string; title: string }

/** The status filter's toggles, in the status columns' order; the word at a card's side. */
export const STATUS_CHIPS: Chip<string>[] = [
  { key: 'a', label: 'A', title: 'active' },
  { key: 'p', label: 'P', title: 'pending' },
  { key: 'w', label: 'W', title: 'waiting' },
  { key: 'r', label: 'R', title: 'recurring (template)' },
  { key: 'c', label: 'C', title: 'completed' },
  { key: 'd', label: 'D', title: 'deleted' },
]

const STATUS_KEY: Record<AllStatus, string> = {
  active: 'a',
  pending: 'p',
  waiting: 'w',
  recurring: 'r',
  completed: 'c',
  deleted: 'd',
}

const STATUS_KEYS = STATUS_CHIPS.map((c) => c.key)

/** A task's status key, as the `all` board names it; undefined for old deleted tasks. */
export function statusKeyOf(task: Task, now: Date): string | undefined {
  const status = allStatusOf(task, now)
  return status && STATUS_KEY[status]
}

/**
 * The statuses shown, from the page's query (`?st=apw`). No parameter, or an
 * empty or unknown one, shows all, as the priority filter does.
 */
export function statusesFromQuery(search: string): Set<string> {
  const raw = new URLSearchParams(search).get('st')
  const keys = [...(raw ?? '')].filter((k) => STATUS_KEYS.includes(k))
  return new Set(keys.length > 0 ? keys : STATUS_KEYS)
}

/** The query parameter for a set of shown statuses: '' when all are shown. */
export function paramFromStatuses(shown: Set<string>): string {
  if (STATUS_KEYS.every((k) => shown.has(k))) return ''
  return `st=${STATUS_KEYS.filter((k) => shown.has(k)).join('')}`
}

/**
 * The due filter's toggles, after Taskwarrior's virtual tags (OVERDUE, TODAY,
 * DUE for the next 7 days, and any due). None set: no filter; set ones are
 * alternatives, a card shows when it matches one.
 */
export const DUE_CHIPS: Chip<string>[] = [
  { key: 'o', label: 'over', title: 'overdue (+OVERDUE)' },
  { key: 't', label: 'today', title: 'due today (+TODAY)' },
  { key: 'w', label: '7d', title: 'due in the next 7 days, today included (+DUE)' },
  { key: 'd', label: 'due', title: 'has a due date' },
]

const DUE_KEYS = DUE_CHIPS.map((c) => c.key)

const DAY = 86_400_000

/** Local midnight of the day a date falls on. */
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())

/**
 * The day a task is due, as its card reads it: a due at midnight is the end
 * of the day before (`due:tomorrow` reads as "by the end of today").
 * Taskwarrior's TODAY differs on that one case.
 */
export function dueDayOf(task: Task): Date | undefined {
  const due = parseDate(task.due)
  if (!due) return undefined
  const atMidnight = due.getHours() === 0 && due.getMinutes() === 0
  return startOfDay(atMidnight ? new Date(due.getTime() - 1) : due)
}

/** Whether a task matches one due toggle. */
function matchesDue(task: Task, key: string, now: Date): boolean {
  const day = dueDayOf(task)
  if (!day) return false
  if (key === 'd') return true
  if (key === 'o') return task.status === 'pending' && isOverdue(task, now)
  const today = startOfDay(now).getTime()
  const offset = Math.round((day.getTime() - today) / DAY)
  if (key === 't') return offset === 0
  return offset >= 0 && offset < 7
}

/** No toggle set: every task; else those matching one of them. */
export function matchesDues(task: Task, set: Set<string>, now: Date): boolean {
  return set.size === 0 || [...set].some((k) => matchesDue(task, k, now))
}

/** The due toggles set, from the page's query (`?due=ot`); none when absent. */
export function duesFromQuery(search: string): Set<string> {
  const raw = new URLSearchParams(search).get('due') ?? ''
  return new Set([...raw].filter((k) => DUE_KEYS.includes(k)))
}

/** The tags set, from the page's query (`?tag=home,idea`); none when absent. */
export function tagsFromQuery(search: string): Set<string> {
  const raw = new URLSearchParams(search).get('tag') ?? ''
  return new Set(raw.split(',').filter(Boolean))
}

/** The query parameter for the tags set, sorted: '' when none is. */
export function paramFromTags(set: Set<string>): string {
  return set.size > 0 ? `tag=${[...set].sort().map(encodeURIComponent).join(',')}` : ''
}

/** No tag set: every task; else those carrying one of them. */
export const matchesTags = (task: Task, set: Set<string>) =>
  set.size === 0 || (task.tags ?? []).some((t) => set.has(t))

/** The key of tasks without a project in the project filter. */
export const NO_PROJECT = '-'

/** A task's key in the project filter: its whole project path, or NO_PROJECT. */
export const projectKeyOf = (task: Task) => task.project || NO_PROJECT

/**
 * The project filter's keys for these paths: each path and every parent of it
 * (`home.garden` gives `home` too), so a parent picks its whole subtree.
 */
export function projectPaths(paths: Iterable<string>): string[] {
  const out = new Set<string>()
  for (const path of paths) {
    if (path === NO_PROJECT) {
      out.add(path)
      continue
    }
    const parts = path.split('.')
    for (let i = 1; i <= parts.length; i++) out.add(parts.slice(0, i).join('.'))
  }
  return [...out]
}

/** The projects set, from the page's query (`?proj=home,work.mail`); none when absent. */
export function projectsFromQuery(search: string): Set<string> {
  const raw = new URLSearchParams(search).get('proj') ?? ''
  return new Set(raw.split(',').filter(Boolean))
}

/** The query parameter for the projects set, sorted: '' when none is. */
export function paramFromProjects(set: Set<string>): string {
  return set.size > 0 ? `proj=${[...set].sort().map(encodeURIComponent).join(',')}` : ''
}

/** No project set: every task; else those in one of them or below it (`home` takes `home.garden`). */
export const matchesProjects = (task: Task, set: Set<string>) => {
  if (set.size === 0) return true
  const key = projectKeyOf(task)
  if (key === NO_PROJECT) return set.has(NO_PROJECT)
  for (let at = key.length; at > 0; at = key.lastIndexOf('.', at - 1)) {
    if (set.has(key.slice(0, at))) return true
  }
  return false
}

/** The query parameter for the due toggles set: '' when none is. */
export function paramFromDues(set: Set<string>): string {
  const keys = DUE_KEYS.filter((k) => set.has(k))
  return keys.length > 0 ? `due=${keys.join('')}` : ''
}

const BOARDS: GroupBy[] = ['project', 'status', 'tag', 'attribute', 'all', 'flow']

/** The board, from the page's query (`?board=tag`); `project` otherwise. */
export function boardFromQuery(search: string): GroupBy {
  const raw = new URLSearchParams(search).get('board')
  return BOARDS.find((b) => b === raw) ?? 'project'
}

/** The query parameters for the board: '' for `project`, the default; the attribute board names its UDA. */
export function paramFromBoard(board: GroupBy, attribute: string | undefined): string {
  if (board === 'project') return ''
  const attr = board === 'attribute' && attribute ? `&attr=${encodeURIComponent(attribute)}` : ''
  return `board=${board}${attr}`
}

/** The attribute board's UDA, from the page's query (`?attr=goal`). */
export const attributeFromQuery = (search: string) =>
  new URLSearchParams(search).get('attr') ?? undefined

const SORT_PARAM: Record<SortBy, string> = { priority: '', updated: 'upd', entry: 'ent' }

/** The card order, from the page's query (`?sort=upd`, `?sort=ent`); priority otherwise. */
export function sortFromQuery(search: string): SortBy {
  const raw = new URLSearchParams(search).get('sort')
  const found = (Object.keys(SORT_PARAM) as SortBy[]).find((k) => raw && SORT_PARAM[k] === raw)
  return found ?? 'priority'
}

/** The query parameter for the card order: '' for priority, the default. */
export function paramFromSort(sortBy: SortBy): string {
  return SORT_PARAM[sortBy] ? `sort=${SORT_PARAM[sortBy]}` : ''
}

/** Project paths in tree order: by segment, so a parent sits right before its sub-projects. */
export function comparePaths(a: string, b: string): number {
  const x = a.split('.')
  const y = b.split('.')
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const c = x[i].localeCompare(y[i])
    if (c !== 0) return c
  }
  return x.length - y.length
}
