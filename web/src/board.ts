import type { Task } from './types'

import { titleOf, udaOf, type Titles } from './attributes'

/**
 * Boards. `project` and `status` show the work to pick from; `tag` one column
 * per tag (a task with two tags shows in both); `attribute` one column per
 * value of a chosen user-defined attribute, a value that is a task's uuid
 * titled with that task's description; `all` every task but deleted ones,
 * recurring templates and old completions included, by project; `flow` one
 * list across projects, every status the boards show plus recent deletions
 * (the filters narrow it), in columns that keep their cards (FlowBoard).
 * Only `flow` takes a sort and shows deletions.
 */
export type GroupBy = 'project' | 'status' | 'tag' | 'attribute' | 'all' | 'flow'

export type Column = { key: string; title: string; tasks: Task[] }

/** How many days of ended tasks (completed, or on the flow board deleted, by `end`) the boards show. */
export const COMPLETED_DAYS = 7

/**
 * Card order on the flow board (the other boards keep `priority`): `priority` (the queue's order, compareTasks),
 * `updated` (latest `modified` first, so the recent activity tops a column) or
 * `entry` (oldest entry first: the order ids are given in, ended tasks included,
 * which have no id).
 */
export type SortBy = 'priority' | 'updated' | 'entry'

/** Oldest entry first, as `task` numbers its working set. */
export function compareEntry(a: Task, b: Task): number {
  return (a.entry ?? '').localeCompare(b.entry ?? '')
}

/** Latest `modified` first; a task never modified counts from its entry. */
export function compareUpdated(a: Task, b: Task): number {
  return (b.modified ?? b.entry ?? '').localeCompare(a.modified ?? a.entry ?? '')
}

/** Parse `YYYYMMDDTHHMMSSZ` (task export dates). */
export function parseDate(value: string | undefined): Date | undefined {
  const m = value?.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/)
  if (!m) return undefined
  const [, y, mo, d, h, mi, s] = m.map(Number)
  return new Date(Date.UTC(y, mo - 1, d, h, mi, s))
}

/** Scheduled and its time has come. */
const isReady = (task: Task, now: Date) => {
  const scheduled = parseDate(task.scheduled)
  return scheduled !== undefined && scheduled <= now
}

/** Due and its time has passed (Taskwarrior's +OVERDUE). */
export const isOverdue = (task: Task, now: Date) => {
  const due = parseDate(task.due)
  return due !== undefined && due <= now
}

const isWaiting = (task: Task, now: Date) => {
  const wait = parseDate(task.wait)
  return wait !== undefined && wait > now
}

/**
 * Status columns, in Taskwarrior's words: `active` (started, the `active`
 * report), `pending`, `waiting` (`+WAITING`) and `completed`; `deleted` too,
 * which only the flow board shows (both ended: shown for COMPLETED_DAYS after `end`).
 */
export type StatusKey = 'active' | 'pending' | 'waiting' | 'completed' | 'deleted'

export const STATUS_COLUMNS: { key: StatusKey; title: string }[] = [
  { key: 'active', title: 'active' },
  { key: 'pending', title: 'pending' },
  { key: 'waiting', title: 'waiting' },
  { key: 'completed', title: 'completed' },
]

/** Done with: completed or deleted. Flow cards show these as a faded frame. */
export const isEnded = (task: Task) => task.status === 'completed' || task.status === 'deleted'

/** The status column of a task, or undefined when no column shows it. */
export function statusOf(task: Task, now: Date): StatusKey | undefined {
  if (task.status === 'completed' || task.status === 'deleted') {
    const end = parseDate(task.end)
    const since = now.getTime() - COMPLETED_DAYS * 86_400_000
    return end && end.getTime() >= since ? task.status : undefined
  }
  if (task.status !== 'pending') return undefined
  if (task.start) return 'active'
  if (isWaiting(task, now)) return 'waiting'
  return 'pending'
}

/** A status on the `all` board: the status columns' words, plus `recurring` (a template). */
export type AllStatus = StatusKey | 'recurring'

/** Its status on the `all` board: any completion, however old; recent deletions (flow only). */
export function allStatusOf(task: Task, now: Date): AllStatus | undefined {
  if (task.status === 'recurring') return 'recurring'
  if (task.status === 'completed') return 'completed'
  return statusOf(task, now)
}

/** The `all` board's order within a column; templates between waiting and completed. */
const ALL_RANK: Record<AllStatus, number> = {
  active: 0,
  pending: 1,
  waiting: 2,
  recurring: 3,
  completed: 4,
  deleted: 5,
}

const PRIORITY_RANK: Record<string, number> = { H: 0, M: 1, L: 2 }

/** Status columns' order, for a column that mixes statuses (the project board). */
const STATUS_RANK = Object.fromEntries(STATUS_COLUMNS.map(({ key }, i) => [key, i]))

/** The status columns' order (active, pending, waiting, completed), so a waiting
 *  task never tops a column whatever its priority; then priority H, M, L, none;
 *  then the earliest due; then scheduled tasks whose time has come; then the oldest
 *  entry. Completed: latest end first. */
export function compareTasks(a: Task, b: Task, now = new Date()): number {
  const sa = STATUS_RANK[statusOf(a, now) ?? 'completed']
  const sb = STATUS_RANK[statusOf(b, now) ?? 'completed']
  if (sa !== sb) return sa - sb
  const pa = PRIORITY_RANK[a.priority ?? ''] ?? 3
  const pb = PRIORITY_RANK[b.priority ?? ''] ?? 3
  if (pa !== pb) return pa - pb
  // The deadline next, as Taskwarrior weighs it second only to +next; it never
  // outranks priority. No due sorts last.
  if (a.due || b.due) {
    if (!a.due) return 1
    if (!b.due) return -1
    if (a.due !== b.due) return a.due.localeCompare(b.due)
  }
  // Scheduled counts once its time has come (Taskwarrior's +READY), in clock
  // order, so the work under way heads a column. A later start is no claim
  // to the top.
  const ra = isReady(a, now)
  const rb = isReady(b, now)
  if (ra !== rb) return ra ? -1 : 1
  if (ra && a.scheduled !== b.scheduled) return a.scheduled!.localeCompare(b.scheduled!)
  if (a.end || b.end) return (b.end ?? '').localeCompare(a.end ?? '')
  return (a.entry ?? '').localeCompare(b.entry ?? '')
}

/** Top level of a dotted project (`home.garden` → `home`). */
export const projectRoot = (task: Task) => task.project?.split('.')[0] ?? ''

/** Rank of a top-level project for the column order; lower first, ties by name. */
export type ProjectRank = (root: string) => number

/** Cards a board shows; a tag filter, say. */
export type Keep = (task: Task) => boolean

export type BoardOptions = {
  projectRank?: ProjectRank
  keep?: Keep
  sortBy?: SortBy
  /** The attribute board's UDA. */
  attribute?: string
  /** Descriptions by uuid: the attribute board's titles. */
  titles?: Titles
}

export function buildColumns(
  tasks: Task[],
  groupBy: GroupBy,
  now = new Date(),
  {
    projectRank = () => 0,
    keep = () => true,
    sortBy = 'priority',
    attribute,
    titles = new Map(),
  }: BoardOptions = {},
): Column[] {
  const byPriority = (a: Task, b: Task) => compareTasks(a, b, now)
  if (groupBy === 'flow') {
    const compare =
      sortBy === 'updated' ? compareUpdated : sortBy === 'entry' ? compareEntry : byPriority
    const every = tasks.filter((t) => statusOf(t, now) !== undefined && keep(t)).sort(compare)
    return [{ key: 'flow', title: 'flow', tasks: every }]
  }
  // The other boards never show deleted tasks.
  tasks = tasks.filter((t) => t.status !== 'deleted')
  const shown = (t: Task) => statusOf(t, now) !== undefined && keep(t)
  const compare = byPriority
  if (groupBy === 'status') {
    return STATUS_COLUMNS.map(({ key, title }) => ({
      key,
      title,
      tasks: tasks.filter((t) => keep(t) && statusOf(t, now) === key).sort(compare),
    }))
  }
  if (groupBy === 'all') {
    const rank = (t: Task) => ALL_RANK[allStatusOf(t, now) ?? 'completed']
    const every = tasks.filter((t) => allStatusOf(t, now) !== undefined && keep(t))
    return byProject(every, projectRank, (a, b) => rank(a) - rank(b) || compare(a, b))
  }
  if (groupBy === 'tag') {
    // Recent completions stay, below the open ones (compareTasks), so a
    // column shows its progress.
    const every = tasks.filter(shown)
    const names = [...new Set(every.flatMap((t) => t.tags ?? []))].sort()
    const columns = names.map((name) => ({
      key: `+${name}`,
      title: `+${name}`,
      tasks: every.filter((t) => t.tags?.includes(name)).sort(compare),
    }))
    const untagged = every.filter((t) => !t.tags?.length).sort(compare)
    return untagged.length > 0
      ? [...columns, { key: '', title: '(no tag)', tasks: untagged }]
      : columns
  }
  if (groupBy === 'attribute') {
    if (!attribute) return []
    const every = tasks.filter((t) => shown(t) && udaOf(t, attribute) !== undefined)
    const values = [...new Set(every.map((t) => udaOf(t, attribute)!))]
    return values
      .map((value) => ({
        key: value,
        title: titleOf(value, titles) ?? value,
        tasks: every.filter((t) => udaOf(t, attribute) === value).sort(compare),
      }))
      .sort((a, b) => a.title.localeCompare(b.title))
  }
  // Project board: the work to pick from, as `task next` lists it: not
  // completed, not waiting. Waiting tasks show in the status board only.
  const open = tasks.filter((t) => {
    const status = statusOf(t, now)
    return keep(t) && status !== undefined && status !== 'completed' && status !== 'waiting'
  })
  return byProject(open, projectRank, compare)
}

/** One column per top-level project: by rank, then name; unassigned last. */
function byProject(
  tasks: Task[],
  projectRank: ProjectRank,
  compare: (a: Task, b: Task) => number,
): Column[] {
  const roots = [...new Set(tasks.map(projectRoot))].sort((a, b) =>
    a === '' ? 1 : b === '' ? -1 : projectRank(a) - projectRank(b) || a.localeCompare(b),
  )
  return roots.map((root) => ({
    key: root,
    title: root || '(none)',
    tasks: tasks.filter((t) => projectRoot(t) === root).sort(compare),
  }))
}

/** User tags on the tasks, for the filter: virtual tags are not in an export. */
export function tagsOf(tasks: Task[]): string[] {
  return [...new Set(tasks.flatMap((t) => t.tags ?? []))].sort()
}
