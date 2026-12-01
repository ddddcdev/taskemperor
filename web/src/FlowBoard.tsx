import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { placeCards, sameLayout, type Layout } from './flow'
import type { Task } from './types'
import { WidthHandle } from './WidthHandle'

type Props = {
  /** The cards, in the board's sort order. */
  tasks: Task[]
  /** The view (sort, filters, a reflow request); a new one lays the board out afresh. */
  resetKey: string
  /** Where new cards go: `head` when the latest update comes first. */
  at: 'head' | 'tail'
  renderCard: (task: Task) => ReactNode
  /** The card width, set by dragging a column's edge; a new one lays the board out afresh. */
  width: number
  onWidth: (px: number) => void
}

/** Board column width; the wrapper's padding is in the measured height. */
const COLUMN = 'w-[min(85vw,var(--card-width))] shrink-0'
const ITEM = 'pt-0.5 pr-1.5 pb-1 pl-0.5'

/**
 * One list across projects in columns that fill to the bottom and continue
 * to the right: no vertical scroll, the overflow scrolls sideways. Cards keep
 * their columns once placed (`placeCards`); a new view, or a new height of
 * the board, lays it out afresh. New cards are measured off screen first.
 */
export function FlowBoard({ tasks, resetKey, at, renderCard, width, onWidth }: Props) {
  const mainRef = useRef<HTMLElement>(null)
  const [limit, setLimit] = useState(0)
  const [layout, setLayout] = useState<{ key: string; cols: Layout }>({ key: '', cols: [] })
  const heights = useRef(new Map<string, number>())
  const probes = useRef(new Map<string, HTMLDivElement>())

  const key = `${resetKey}|${limit}|${width}`
  const cols = layout.key === key ? layout.cols : []
  const byUuid = useMemo(() => new Map(tasks.map((t) => [t.uuid, t])), [tasks])
  const placed = new Set(cols.flat())
  const fresh = tasks.filter((t) => !placed.has(t.uuid))

  // A column's height: the board's, inside its padding.
  useLayoutEffect(() => {
    const el = mainRef.current
    if (!el) return
    const observer = new ResizeObserver(() => {
      const style = getComputedStyle(el)
      const inner = el.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)
      setLimit(Math.floor(inner))
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Measure the new cards, then place them; drop the cards gone. Runs again
  // after its own update and settles once the layout stops changing.
  useLayoutEffect(() => {
    if (limit <= 0) return
    const current = layout.key === key ? layout.cols : []
    const placedNow = new Set(current.flat())
    for (const t of tasks) {
      if (placedNow.has(t.uuid)) continue
      const el = probes.current.get(t.uuid)
      if (el) heights.current.set(t.uuid, el.offsetHeight)
    }
    const next = placeCards(
      current,
      tasks.map((t) => t.uuid),
      heights.current,
      limit,
      at,
    )
    if (layout.key !== key || !sameLayout(next, current)) setLayout({ key, cols: next })
  }, [tasks, layout, key, limit, at])

  return (
    <main ref={mainRef} className="relative min-h-0 flex-1 overflow-x-auto overflow-y-hidden p-2">
      <div className="flex h-full gap-2">
        {cols.map((col, i) => (
          // A card that grew past the bottom since it was placed scrolls its column.
          <div key={i} className={`${COLUMN} relative`}>
            <div className="flex h-full flex-col overflow-y-auto">
              {col.map((uuid) => {
                const t = byUuid.get(uuid)
                return (
                  t && (
                    <div key={uuid} className={ITEM}>
                      {renderCard(t)}
                    </div>
                  )
                )
              })}
            </div>
            <WidthHandle width={width} onChange={onWidth} />
          </div>
        ))}
      </div>
      {fresh.length > 0 && (
        <div
          aria-hidden
          className={`${COLUMN} pointer-events-none invisible absolute top-0 left-0`}
        >
          {fresh.map((t) => (
            <div
              key={t.uuid}
              className={ITEM}
              ref={(el) => {
                if (el) probes.current.set(t.uuid, el)
                else probes.current.delete(t.uuid)
              }}
            >
              {renderCard(t)}
            </div>
          ))}
        </div>
      )}
    </main>
  )
}
