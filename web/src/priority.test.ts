import { describe, expect, it } from 'vitest'
import { NO_PRIORITY, paramFromPriorities, prioritiesFromQuery, priorityKeyOf } from './priority'
import type { Task } from './types'

const task = (priority?: string): Task => ({
  uuid: 'u',
  id: 1,
  description: 'x',
  status: 'pending',
  priority,
})

describe('priorityKeyOf', () => {
  it('keeps H, M and L; anything else is none', () => {
    expect(priorityKeyOf(task('H'))).toBe('H')
    expect(priorityKeyOf(task('L'))).toBe('L')
    expect(priorityKeyOf(task())).toBe(NO_PRIORITY)
    expect(priorityKeyOf(task(''))).toBe(NO_PRIORITY)
    expect(priorityKeyOf(task('X'))).toBe(NO_PRIORITY)
  })
})

describe('priority query', () => {
  it('shows all without a parameter, or with an empty or unknown one', () => {
    for (const search of ['', '?pri=', '?pri=xyz', '?cat=2']) {
      expect([...prioritiesFromQuery(search)]).toEqual(['H', 'M', 'L', '-'])
    }
  })

  it('reads the keys, dropping unknown ones', () => {
    expect([...prioritiesFromQuery('?cat=2&pri=H-z')]).toEqual(['H', '-'])
  })

  it('writes nothing when all are shown, else the keys in order', () => {
    expect(paramFromPriorities(new Set(['H', 'M', 'L', '-']))).toBe('')
    expect(paramFromPriorities(new Set(['-', 'H']))).toBe('pri=H-')
  })

  it('round-trips', () => {
    const shown = new Set(['M', 'L'])
    expect(prioritiesFromQuery(`?${paramFromPriorities(shown)}`)).toEqual(shown)
  })
})
