import { describe, expect, it } from 'vitest'
import { coloring, hashColor, PALETTE, parentOf } from './palette'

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

  it('colours each project path on its own, never as its parent', () => {
    const c = coloring({
      projects: [
        { name: 'home', color: 'green' },
        { name: 'home.garden', color: 'yellow' },
      ],
    })
    expect(c.swatchOf('home.garden')).toEqual(PALETTE.yellow)
    // Not set: a colour of its own, not home's.
    const subs = ['home.kitchen', 'home.mail', 'home.a', 'home.b', 'home.c', 'home.d', 'home.e']
    for (const sub of subs) expect(c.swatchOf(sub)).not.toEqual(PALETTE.green)
    // Unset parents too: a child never matches its parent.
    for (const path of ['a.b', 'x.y.z', 'work.mail', 'work.review', 'q.r.s.t']) {
      expect(coloring(config).swatchOf(path)).not.toEqual(coloring(config).swatchOf(parentOf(path)))
    }
  })

  it('ranks a top-level project by the first line naming it or a sub-project', () => {
    const c = coloring({
      projects: [
        { name: 'work.mail', color: 'teal' },
        { name: 'home', color: 'green' },
      ],
    })
    expect([c.rank('work'), c.rank('home'), c.rank('garden')]).toEqual([0, 1, 2])
  })

  it('keeps siblings on the board apart, set ones holding their colour', () => {
    const paths = ['work.mail', 'work.review', 'work.a', 'work.b', 'home.garden', 'home.kitchen']
    const c = coloring(
      {
        projects: [
          { name: 'work', color: 'blue' },
          { name: 'work.mail', color: 'teal' },
        ],
      },
      paths,
    )
    expect(c.swatchOf('work.mail')).toEqual(PALETTE.teal)
    const work = ['work', 'work.mail', 'work.review', 'work.a', 'work.b'].map(c.swatchOf)
    expect(new Set(work).size).toBe(work.length)
    const home = ['home', 'home.garden', 'home.kitchen'].map(c.swatchOf)
    expect(new Set(home).size).toBe(home.length)
    // The same board gives the same colours.
    const again = coloring(
      {
        projects: [
          { name: 'work', color: 'blue' },
          { name: 'work.mail', color: 'teal' },
        ],
      },
      [...paths].reverse(),
    )
    for (const p of paths) expect(again.swatchOf(p)).toEqual(c.swatchOf(p))
  })
})
