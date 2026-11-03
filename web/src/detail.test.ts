import { describe, expect, it } from 'vitest'
import { detailRows, taskRef } from './detail'
import type { Task } from './types'

const task = {
  uuid: '1a2b3c4d-0000-4000-8000-000000000000',
  id: 3,
  description: 'write the detail view',
  status: 'pending',
  zeta: 'custom uda',
  note: 'notes/x.md',
  tags: ['idea', 'later'],
  project: 'home.garden',
  entry: '20261027T035310Z',
  annotations: [{ entry: '20261027T040000Z', description: 'note' }],
} as Task

describe('detailRows', () => {
  it('lists known attributes first, then the rest, without the header fields', () => {
    expect(detailRows(task).map((r) => r.name)).toEqual([
      'status',
      'project',
      'tags',
      'entry',
      'note',
      'zeta',
    ])
  })

  it('shows tags the Taskwarrior way', () => {
    expect(detailRows(task).find((r) => r.name === 'tags')?.value).toBe('+idea +later')
  })
})

describe('taskRef', () => {
  it('uses the first 8 characters of the uuid', () => {
    expect(taskRef(task)).toBe('task 1a2b3c4d')
  })
})
