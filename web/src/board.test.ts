import { describe, expect, it } from 'vitest'
import {
  allStatusOf,
  buildColumns,
  compareTasks,
  compareUpdated,
  parseDate,
  statusOf,
  tagsOf,
} from './board'
import type { Task } from './types'

const now = new Date(Date.UTC(2026, 9, 27, 12, 0, 0))

const task = (over: Partial<Task>): Task => ({
  uuid: over.description ?? 'x',
  id: 1,
  description: 'x',
  status: 'pending',
  entry: '20261001T000000Z',
  ...over,
})

describe('parseDate', () => {
  it('reads task export dates', () => {
    expect(parseDate('20261027T035310Z')?.toISOString()).toBe('2026-10-27T03:53:10.000Z')
    expect(parseDate('2026-10-27')).toBeUndefined()
  })
})

describe('statusOf', () => {
  it('puts each task in one column', () => {
    expect(statusOf(task({ start: '20261020T000000Z' }), now)).toBe('active')
    expect(statusOf(task({ wait: '20261130T000000Z' }), now)).toBe('waiting')
    expect(statusOf(task({ wait: '20261001T000000Z' }), now)).toBe('pending')
    expect(statusOf(task({ tags: ['idea', 'later'] }), now)).toBe('pending')
    expect(statusOf(task({}), now)).toBe('pending')
  })

  it('shows only recent completions and hides recurring templates', () => {
    expect(statusOf(task({ status: 'completed', end: '20261025T000000Z' }), now)).toBe('completed')
    expect(statusOf(task({ status: 'completed', end: '20261001T000000Z' }), now)).toBeUndefined()
    expect(statusOf(task({ status: 'recurring' }), now)).toBeUndefined()
  })

  it('shows recent deletions as deleted, old or end-less ones not at all', () => {
    expect(statusOf(task({ status: 'deleted', end: '20261025T000000Z' }), now)).toBe('deleted')
    expect(statusOf(task({ status: 'deleted', end: '20261001T000000Z' }), now)).toBeUndefined()
    expect(statusOf(task({ status: 'deleted' }), now)).toBeUndefined()
  })
})

describe('compareTasks', () => {
  it('orders by priority, then oldest entry', () => {
    const list = [
      task({ description: 'none-old', entry: '20260101T000000Z' }),
      task({ description: 'L', priority: 'L' }),
      task({ description: 'H-new', priority: 'H', entry: '20261020T000000Z' }),
      task({ description: 'H-old', priority: 'H', entry: '20261001T000000Z' }),
    ]
    expect(list.sort(compareTasks).map((t) => t.description)).toEqual([
      'H-old',
      'H-new',
      'L',
      'none-old',
    ])
  })

  it('runs started schedules in clock order, ahead of the rest; a later start is no claim', () => {
    // 2026-10-29 14:00 JST
    const at = new Date(Date.UTC(2026, 9, 29, 5, 0, 0))
    const list = [
      task({ description: 'plain-old', entry: '20260101T000000Z' }),
      task({ description: '18:00', scheduled: '20261029T090000Z', entry: '20261028T100200Z' }),
      task({ description: '13:00', scheduled: '20261029T040000Z', entry: '20261028T100000Z' }),
      task({ description: '08:00', scheduled: '20261028T230000Z', entry: '20261028T100100Z' }),
    ]
    expect(list.sort((a, b) => compareTasks(a, b, at)).map((t) => t.description)).toEqual([
      '08:00',
      '13:00',
      'plain-old',
      '18:00',
    ])
  })

  it('puts the earliest due next after priority, no due last; never above a higher priority', () => {
    const list = [
      task({ description: 'none', entry: '20260101T000000Z' }),
      task({ description: 'due-late', due: '20261120T150000Z' }),
      task({ description: 'H', priority: 'H' }),
      task({ description: 'due-soon', due: '20261105T150000Z' }),
    ]
    expect(list.sort((a, b) => compareTasks(a, b, now)).map((t) => t.description)).toEqual([
      'H',
      'due-soon',
      'due-late',
      'none',
    ])
  })

  it('sinks waiting below pending whatever its priority; a tag is no status', () => {
    const list = [
      task({ description: 'tagged-H', priority: 'H', tags: ['later'] }),
      task({ description: 'waiting-H', priority: 'H', wait: '20261130T000000Z' }),
      task({ description: 'pending-L', priority: 'L' }),
      task({ description: 'active-none', start: '20261020T000000Z' }),
      task({ description: 'waited-out-M', priority: 'M', wait: '20261001T000000Z' }),
    ]
    expect(list.sort((a, b) => compareTasks(a, b, now)).map((t) => t.description)).toEqual([
      'active-none',
      'tagged-H',
      'waited-out-M',
      'pending-L',
      'waiting-H',
    ])
  })
})

describe('compareUpdated', () => {
  it('puts the latest modified first; entry stands in for a task never modified', () => {
    const list = [
      task({ description: 'old', modified: '20261001T000000Z' }),
      task({ description: 'entry-only', entry: '20261020T000000Z' }),
      task({ description: 'new', modified: '20261026T000000Z' }),
    ]
    expect(list.sort(compareUpdated).map((t) => t.description)).toEqual([
      'new',
      'entry-only',
      'old',
    ])
  })
})

describe('buildColumns', () => {
  it('groups open work by top-level project, unassigned last', () => {
    const cols = buildColumns(
      [
        task({ description: 'a', project: 'work.reports' }),
        task({ description: 'b' }),
        task({ description: 'c', project: 'home.garden' }),
        task({ description: 'd', project: 'home', status: 'completed', end: '20261026T000000Z' }),
        task({ description: 'e', project: 'work', wait: '20261130T000000Z' }),
        task({ description: 'f', project: 'work', tags: ['later'] }),
      ],
      'project',
      now,
    )
    expect(cols.map((c) => [c.title, c.tasks.map((t) => t.description)])).toEqual([
      ['home', ['c']],
      ['work', ['a', 'f']],
      ['(none)', ['b']],
    ])
  })

  it('keeps ended tasks off the project board; the flow board lists them, in its sort', () => {
    const tasks = [
      task({ description: 'open', project: 'dev', priority: 'H', modified: '20261020T000000Z' }),
      task({
        description: 'done',
        project: 'dev',
        status: 'completed',
        end: '20261026T000000Z',
        modified: '20261026T000000Z',
      }),
      task({
        description: 'dropped',
        project: 'dev',
        status: 'deleted',
        end: '20261025T000000Z',
        modified: '20261025T000000Z',
      }),
      task({ description: 'stale', project: 'dev', status: 'deleted', end: '20260901T000000Z' }),
    ]
    expect(buildColumns(tasks, 'project', now)[0].tasks.map((t) => t.description)).toEqual(['open'])
    const names = (sortBy: 'priority' | 'updated' | 'entry') =>
      buildColumns(tasks, 'flow', now, { sortBy })[0].tasks.map((t) => t.description)
    expect(names('priority')).toEqual(['open', 'done', 'dropped'])
    expect(names('updated')).toEqual(['done', 'dropped', 'open'])
    tasks[0].entry = '20261010T000000Z'
    tasks[1].entry = '20261005T000000Z'
    expect(names('entry')).toEqual(['dropped', 'done', 'open'])
  })

  it('shows waiting tasks in the status board only', () => {
    const waiting = task({ description: 'w', project: 'eco', wait: '20261130T000000Z' })
    expect(buildColumns([waiting], 'project', now)).toEqual([])
    expect(buildColumns([waiting], 'status', now).find((c) => c.key === 'waiting')?.tasks).toEqual([
      waiting,
    ])
  })
})

describe('flow board', () => {
  it('lists every shown task in one column across projects', () => {
    const tasks = [
      task({ description: 'a', project: 'dev', modified: '20261020T000000Z' }),
      task({
        description: 'w',
        project: 'eco',
        wait: '20261130T000000Z',
        modified: '20261026T000000Z',
      }),
      task({
        description: 'd',
        project: 'eco',
        status: 'completed',
        end: '20261025T000000Z',
        modified: '20261025T000000Z',
      }),
    ]
    const cols = buildColumns(tasks, 'flow', now, { sortBy: 'updated' })
    expect(cols.map((c) => c.tasks.map((t) => t.description))).toEqual([['w', 'd', 'a']])
  })
})

describe('tag and attribute boards', () => {
  const goal = task({
    description: 'Goal',
    uuid: '11111111-1111-4111-8111-111111111111',
    tags: ['goal'],
  })
  const child = task({ description: 'c', tags: ['idea', 'home'], goal: goal.uuid } as Partial<Task>)
  const done = task({
    description: 'd',
    goal: goal.uuid,
    status: 'completed',
    end: '20261025T000000Z',
  } as Partial<Task>)
  const plain = task({ description: 'p', area: 'garden' } as Partial<Task>)
  const all = [goal, child, done, plain]
  const titles = new Map(all.map((t) => [t.uuid, t.description]))
  const cols = (groupBy: 'tag' | 'attribute', attribute?: string, keep?: (t: Task) => boolean) =>
    buildColumns(all, groupBy, now, { attribute, titles, keep }).map((c) => [
      c.title,
      c.tasks.map((t) => t.description),
    ])

  it('gives each tag a column, a task under each of its tags, untagged last', () => {
    expect(cols('tag')).toEqual([
      ['+goal', ['Goal']],
      ['+home', ['c']],
      ['+idea', ['c']],
      ['(no tag)', ['p', 'd']],
    ])
  })

  it('gives each value of a UDA a column, a uuid titled by its task, completions last', () => {
    expect(cols('attribute', 'goal')).toEqual([['Goal', ['c', 'd']]])
    expect(cols('attribute', 'area')).toEqual([['garden', ['p']]])
    expect(cols('attribute')).toEqual([])
  })

  it('takes the filters', () => {
    expect(cols('attribute', 'goal', (t) => t.status === 'pending')).toEqual([['Goal', ['c']]])
  })

  it('lists user tags once, sorted', () => {
    expect(tagsOf(all)).toEqual(['goal', 'home', 'idea'])
  })
})

describe('all board', () => {
  const tasks = [
    task({ description: 'old', project: 'health', status: 'completed', end: '20260901T000000Z' }),
    task({ description: 'tpl', project: 'health', status: 'recurring', tags: ['routine'] }),
    task({ description: 'inst', project: 'health', wait: '20261105T180000Z', tags: ['routine'] }),
    task({ description: 'now', project: 'health', start: '20261027T000000Z' }),
    task({ description: 'next', project: 'health', tags: ['next'] }),
    task({ description: 'gone', project: 'health', status: 'deleted' }),
    task({ description: 'dropped', project: 'health', status: 'deleted', end: '20261026T000000Z' }),
  ]
  const names = (cols: { tasks: { description: string }[] }[]) =>
    cols.map((c) => c.tasks.map((t) => t.description))

  it('names templates, old completions and recent deletions; old deleted tasks have none', () => {
    expect(allStatusOf(tasks[0], now)).toBe('completed')
    expect(allStatusOf(tasks[1], now)).toBe('recurring')
    expect(allStatusOf(tasks[2], now)).toBe('waiting')
    expect(allStatusOf(tasks[5], now)).toBeUndefined()
    expect(allStatusOf(tasks[6], now)).toBe('deleted')
  })

  it('shows every task but deleted ones, by status then the usual order', () => {
    expect(names(buildColumns(tasks, 'all', now))).toEqual([['now', 'next', 'inst', 'tpl', 'old']])
  })

  it('takes the tag filter, so +routine lists templates and instances', () => {
    const routine = (t: { tags?: string[] }) => t.tags?.includes('routine') ?? false
    expect(names(buildColumns(tasks, 'all', now, { keep: routine }))).toEqual([['inst', 'tpl']])
  })
})
