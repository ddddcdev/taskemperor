/**
 * The flow board's layout: columns of task uuids. Once placed, a card keeps
 * its column. A card that goes away leaves its column as it is (the cards
 * below it close up, nothing crosses columns). New cards go to the board's
 * newest end: with `head` (latest update first) to the top of the first
 * column if they all fit, else into new columns on the left; with `tail`
 * to the end of the last column while they fit, else into new columns on
 * the right.
 */
export type Layout = string[][]

/**
 * The next layout: `layout` without the cards no longer `visible`, then the
 * visible cards not placed yet, in `visible`'s order (the board's sort).
 * `heights` are the cards' measured heights, `limit` a column's height. An
 * empty column stays, as a gap; a card taller than a column gets one alone.
 */
export function placeCards(
  layout: Layout,
  visible: string[],
  heights: ReadonlyMap<string, number>,
  limit: number,
  at: 'head' | 'tail' = 'tail',
): Layout {
  const shown = new Set(visible)
  const cols = layout.map((col) => col.filter((u) => shown.has(u)))
  const placed = new Set(cols.flat())
  const height = (u: string) => heights.get(u) ?? 0
  const fresh = visible.filter((u) => !placed.has(u))
  if (at === 'head') {
    if (fresh.length === 0) return cols
    const sum = (list: string[]) => list.reduce((total, u) => total + height(u), 0)
    const first = cols[0]
    if (first && sum(first) + sum(fresh) <= limit) return [[...fresh, ...first], ...cols.slice(1)]
    return [...placeCards([], fresh, heights, limit), ...cols]
  }
  for (const uuid of fresh) {
    const last = cols.at(-1)
    const used = last?.reduce((sum, u) => sum + height(u), 0) ?? 0
    if (last && (last.length === 0 || used + height(uuid) <= limit)) last.push(uuid)
    else cols.push([uuid])
  }
  return cols
}

/** Same columns holding the same cards in the same order. */
export const sameLayout = (a: Layout, b: Layout) =>
  a.length === b.length && a.every((col, i) => col.join() === b[i].join())
