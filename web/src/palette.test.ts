import { describe, expect, it } from 'vitest'
import { coloring, hashColor, PALETTE } from './palette'

describe('coloring', () => {
  const config = {
    projects: [
      { name: 'work', color: 'blue' },
      { name: 'home', color: 'green' },
    ],
  }

  it('takes the colour the config sets, else one from a hash of the name', () => {
    const c = coloring(config)
    expect(c.swatchOf('work')).toEqual(PALETTE.blue)
    expect(c.swatchOf('garden')).toEqual(PALETTE[hashColor('garden')])
    expect(c.swatchOf('')).toBeUndefined()
  })

  it('keeps a hash colour stable and hued', () => {
    expect(hashColor('garden')).toBe(hashColor('garden'))
    const picked = new Set(['a', 'b', 'c', 'reading', 'music', 'work', 'x.y'].map(hashColor))
    expect(picked.has('gray')).toBe(false)
    expect(picked.has('black')).toBe(false)
    expect(picked.size).toBeGreaterThan(2)
  })

  it('orders set projects as the config lists them, the rest after', () => {
    const c = coloring(config)
    expect([c.rank('work'), c.rank('home'), c.rank('garden')]).toEqual([0, 1, 2])
  })

  it('falls back to the hash for a colour the palette lacks', () => {
    const c = coloring({ projects: [{ name: 'work', color: 'chartreuse' }] })
    expect(c.swatchOf('work')).toEqual(PALETTE[hashColor('work')])
  })
})
