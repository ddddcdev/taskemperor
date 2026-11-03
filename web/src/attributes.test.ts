import { describe, expect, it } from 'vitest'
import { titleOf, udaNames, udaOf, udasOf } from './attributes'
import type { Task } from './types'

const task = (over: Record<string, unknown>) =>
  ({ uuid: 'u', id: 1, description: 'x', status: 'pending', ...over }) as Task

describe('UDAs', () => {
  const a = task({ project: 'home', due: '20261101T000000Z', goal: 'g', area: 'garden' })
  const b = task({ note: 'notes/x.md', tags: ['idea'], empty: '' })

  it('are the attributes Taskwarrior does not define, by name', () => {
    expect(udasOf(a)).toEqual([
      ['area', 'garden'],
      ['goal', 'g'],
    ])
    expect(udaNames([a, b])).toEqual(['area', 'goal', 'note'])
  })

  it('read one by name, never a built-in one', () => {
    expect(udaOf(a, 'area')).toBe('garden')
    expect(udaOf(a, 'project')).toBeUndefined()
    expect(udaOf(b, 'empty')).toBeUndefined()
  })
})

describe('titleOf', () => {
  const uuid = '1a2b3c4d-0000-4000-8000-000000000000'
  const titles = new Map([[uuid, 'the parent']])

  it('names a known task by its uuid, nothing else', () => {
    expect(titleOf(uuid, titles)).toBe('the parent')
    expect(titleOf('1a2b3c4d-0000-4000-8000-000000000001', titles)).toBeUndefined()
    expect(titleOf('garden', titles)).toBeUndefined()
  })
})
