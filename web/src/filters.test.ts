import { describe, expect, it } from 'vitest'
import {
  attributeFromQuery,
  boardFromQuery,
  dueDayOf,
  duesFromQuery,
  matchesDues,
  matchesProjects,
  projectPaths,
  comparePaths,
  matchesTags,
  paramFromBoard,
  paramFromDues,
  paramFromProjects,
  paramFromSort,
  paramFromStatuses,
  paramFromTags,
  projectsFromQuery,
  sortFromQuery,
  statusesFromQuery,
  statusKeyOf,
  tagsFromQuery,
} from './filters'
import type { Task } from './types'

// 2026-10-29 14:00 JST
const now = new Date(Date.UTC(2026, 9, 29, 5, 0, 0))

const task = (over: Partial<Task>): Task => ({
  uuid: 'u',
  id: 1,
  description: 'x',
  status: 'pending',
  entry: '20261001T000000Z',
  ...over,
})

describe('status filter', () => {
  it('keys a task by the word at its side, deleted ones by none', () => {
    expect(statusKeyOf(task({ start: '20261029T000000Z' }), now)).toBe('a')
    expect(statusKeyOf(task({}), now)).toBe('p')
    expect(statusKeyOf(task({ wait: '20261105T180000Z' }), now)).toBe('w')
    expect(statusKeyOf(task({ status: 'recurring' }), now)).toBe('r')
    expect(statusKeyOf(task({ status: 'completed', end: '20260101T000000Z' }), now)).toBe('c')
    expect(statusKeyOf(task({ status: 'deleted' }), now)).toBeUndefined()
    expect(statusKeyOf(task({ status: 'deleted', end: '20261029T000000Z' }), now)).toBe('d')
  })

  it('shows all without a parameter, round-trips, writes nothing for all', () => {
    expect([...statusesFromQuery('?pri=H')]).toEqual(['a', 'p', 'w', 'r', 'c', 'd'])
    expect(paramFromStatuses(statusesFromQuery(''))).toBe('')
    expect([...statusesFromQuery('?st=rcx')]).toEqual(['r', 'c'])
    expect(paramFromStatuses(new Set(['c', 'r']))).toBe('st=rc')
  })
})

describe('due filter', () => {
  // `due:tomorrow` (00:00 the next day) reads as the whole of today.
  const today = task({ due: '20261029T150000Z' })
  const overdue = task({ due: '20261028T150000Z' })
  const inWeek = task({ due: '20261104T150000Z' })
  const later = task({ due: '20261120T150000Z' })
  const none = task({})

  it('reads a midnight due as the day before', () => {
    expect(dueDayOf(today)?.getDate()).toBe(29)
    expect(dueDayOf(task({ due: '20261029T120000Z' }))?.getDate()).toBe(29)
    expect(dueDayOf(none)).toBeUndefined()
  })

  it('shows every task with no toggle set', () => {
    expect([today, none].every((t) => matchesDues(t, new Set(), now))).toBe(true)
  })

  it('matches overdue, today, the next 7 days and any due', () => {
    const pick = (keys: string) =>
      [today, overdue, inWeek, later, none]
        .filter((t) => matchesDues(t, new Set(keys), now))
        .map((t) => t.due ?? 'none')
    expect(pick('o')).toEqual([overdue.due])
    expect(pick('t')).toEqual([today.due])
    expect(pick('w')).toEqual([today.due, inWeek.due])
    expect(pick('d')).toEqual([today.due, overdue.due, inWeek.due, later.due])
    expect(pick('ot')).toEqual([today.due, overdue.due])
  })

  it('does not call a completed task overdue', () => {
    expect(matchesDues({ ...overdue, status: 'completed' }, new Set('o'), now)).toBe(false)
  })

  it('round-trips the query; none set writes nothing', () => {
    expect([...duesFromQuery('?due=tox')]).toEqual(['t', 'o'])
    expect(paramFromDues(new Set(['t', 'o']))).toBe('due=ot')
    expect(paramFromDues(new Set())).toBe('')
  })
})

describe('tag filter', () => {
  it('shows every task with no tag set, else those carrying one', () => {
    const routine = task({ tags: ['routine'] })
    const plain = task({})
    expect(matchesTags(plain, new Set())).toBe(true)
    expect(matchesTags(routine, new Set(['idea', 'routine']))).toBe(true)
    expect(matchesTags(plain, new Set(['routine']))).toBe(false)
  })

  it('round-trips the query, sorted; none set writes nothing', () => {
    expect(paramFromTags(new Set(['routine', 'idea']))).toBe('tag=idea,routine')
    expect([...tagsFromQuery('?tag=idea,routine')]).toEqual(['idea', 'routine'])
    expect(tagsFromQuery('?st=r').size).toBe(0)
    expect(paramFromTags(new Set())).toBe('')
  })
})

describe('sort', () => {
  it('reads ?sort=upd / ent, anything else as priority, and writes it back', () => {
    expect(sortFromQuery('?sort=upd')).toBe('updated')
    expect(sortFromQuery('?sort=ent')).toBe('entry')
    expect(paramFromSort('entry')).toBe('sort=ent')
    expect(sortFromQuery('?sort=x')).toBe('priority')
    expect(sortFromQuery('')).toBe('priority')
    expect(paramFromSort('updated')).toBe('sort=upd')
    expect(paramFromSort('priority')).toBe('')
  })
})

describe('project filter', () => {
  it('matches a project and its sub-projects, none set matching all, no project as -', () => {
    const set = projectsFromQuery('?proj=home,-')
    expect(matchesProjects(task({ project: 'home.garden' }), set)).toBe(true)
    expect(matchesProjects(task({}), set)).toBe(true)
    expect(matchesProjects(task({ project: 'work' }), set)).toBe(false)
    expect(matchesProjects(task({ project: 'work' }), new Set())).toBe(true)
    expect(paramFromProjects(set)).toBe('proj=-,home')
    const leaf = new Set(['home.garden'])
    expect(matchesProjects(task({ project: 'home.garden.bed' }), leaf)).toBe(true)
    expect(matchesProjects(task({ project: 'home.garden' }), leaf)).toBe(true)
    expect(matchesProjects(task({ project: 'home' }), leaf)).toBe(false)
    expect(matchesProjects(task({ project: 'home.gardening' }), leaf)).toBe(false)
    expect(matchesProjects(task({}), leaf)).toBe(false)
  })

  it('lists every path with its parents, in tree order', () => {
    const paths = projectPaths(['work.mail', 'home.garden.bed', '-', 'home'])
    expect(paths.filter((p) => p !== '-').sort(comparePaths)).toEqual([
      'home',
      'home.garden',
      'home.garden.bed',
      'work',
      'work.mail',
    ])
    expect(paths).toContain('-')
    expect(comparePaths('home.garden', 'home2')).toBeLessThan(0)
  })
})

describe('board in the query', () => {
  it("round-trips the board and the attribute board's UDA; project is the default", () => {
    expect(boardFromQuery('')).toBe('project')
    expect(boardFromQuery('?board=nope')).toBe('project')
    expect(boardFromQuery('?board=tag')).toBe('tag')
    expect(paramFromBoard('project', 'goal')).toBe('')
    expect(paramFromBoard('tag', 'goal')).toBe('board=tag')
    expect(paramFromBoard('attribute', 'goal')).toBe('board=attribute&attr=goal')
    expect(attributeFromQuery('?board=attribute&attr=goal')).toBe('goal')
  })
})
