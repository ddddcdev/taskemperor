import { describe, expect, it } from 'vitest'
import { placeCards } from './flow'

const h = (entries: Record<string, number>) => new Map(Object.entries(entries))

describe('placeCards', () => {
  const heights = h({ a: 40, b: 40, c: 40, d: 40, e: 40, f: 90 })

  it('fills a column to the limit, then opens the next', () => {
    expect(placeCards([], ['a', 'b', 'c', 'd', 'e'], heights, 100)).toEqual([
      ['a', 'b'],
      ['c', 'd'],
      ['e'],
    ])
  })

  it('keeps placed cards in their columns whatever the new order; gone ones leave', () => {
    const layout = [
      ['a', 'b'],
      ['c', 'd'],
    ]
    expect(placeCards(layout, ['d', 'c', 'a'], heights, 100)).toEqual([['a'], ['c', 'd']])
  })

  it('puts new cards at the end of the last column while they fit, else in a new one', () => {
    const layout = [['a', 'b'], ['c']]
    expect(placeCards(layout, ['e', 'a', 'b', 'c', 'f'], heights, 100)).toEqual([
      ['a', 'b'],
      ['c', 'e'],
      ['f'],
    ])
  })

  it('keeps an emptied column as a gap and fills it when it is the last', () => {
    expect(placeCards([['a'], ['b']], ['a', 'c'], heights, 100)).toEqual([['a'], ['c']])
    expect(placeCards([['a'], ['b'], ['c']], ['a', 'c'], heights, 100)).toEqual([['a'], [], ['c']])
  })

  it('gives a card taller than a column a column of its own', () => {
    expect(placeCards([], ['f', 'a'], heights, 60)).toEqual([['f'], ['a']])
  })

  it('floats new cards to the head: the first column when they all fit, else new columns on the left', () => {
    const layout = [['a'], ['b', 'c']]
    expect(placeCards(layout, ['d', 'c', 'a', 'b'], heights, 100, 'head')).toEqual([
      ['d', 'a'],
      ['b', 'c'],
    ])
    expect(placeCards(layout, ['d', 'e', 'f', 'a', 'b', 'c'], heights, 100, 'head')).toEqual([
      ['d', 'e'],
      ['f'],
      ['a'],
      ['b', 'c'],
    ])
  })

  it('leaves cards already shown where they are at the head too', () => {
    const layout = [['a', 'b'], ['c']]
    expect(placeCards(layout, ['c', 'b', 'a'], heights, 100, 'head')).toEqual(layout)
  })
})
