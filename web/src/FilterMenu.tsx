import { useEffect, useRef, useState, type RefObject } from 'react'

export type FilterItem = {
  key: string
  label: string
  title: string
  /** Nesting level, indented in the menu: a sub-project's depth below its top-level project. */
  depth?: number
  /** A swatch before the label: the project's card colour and edge. */
  color?: string
  edge?: string
}

type Props = {
  /** The menu's name, on its button. */
  name: string
  items: FilterItem[]
  set: Set<string>
  onChange: (next: Set<string>) => void
  /**
   * `show`: every item set by default, unsetting one hides its cards (the
   * priority and status filters). `match`: none set by default (no filter),
   * setting some keeps the cards matching one of them (project, due, tag).
   */
  mode: 'show' | 'match'
}

/**
 * A filter as a drop-down of checkable items: a <details>, a check mark before each set item,
 * a click outside or Escape closes it. Several items can be set; picking one
 * keeps the menu open. The first row sets all (`show`) or clears (`match`).
 * The button reads the choice and takes the accent while it filters.
 */
export function FilterMenu({ name, items, set, onChange, mode }: Props) {
  const box = useRef<HTMLDetailsElement>(null)
  const [open, setOpen] = useState(false)
  useMenuClose(box, open)

  const keys = items.map((i) => i.key)
  const all = keys.every((k) => set.has(k))
  const chosen = items.filter((i) => set.has(i.key))
  const filtering = mode === 'show' ? !all : set.size > 0
  const summary =
    mode === 'show'
      ? all
        ? 'all'
        : chosen.length === 0
          ? 'none'
          : chosen.map((i) => i.label).join(' ')
      : set.size === 0
        ? 'any'
        : chosen.map((i) => i.label).join(' ')

  const toggle = (key: string) => {
    const next = new Set(set)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    onChange(next)
  }
  const head =
    mode === 'show'
      ? { label: 'all', checked: all, pick: () => onChange(new Set(all ? [] : keys)) }
      : { label: 'any', checked: set.size === 0, pick: () => onChange(new Set()) }

  return (
    <details
      ref={box}
      className="filter-menu relative"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary
        className={[
          'btn flex max-w-56 cursor-pointer list-none items-center gap-1.5 py-1 pr-2 pl-2 font-mono text-xs',
          filtering ? 'btn-on' : '',
        ].join(' ')}
        title={`filter by ${name}`}
      >
        <span className="text-muted-fg">{name}</span>
        <span className="truncate">{summary}</span>
        <span aria-hidden className="text-[10px]">
          ▾
        </span>
      </summary>
      <div
        role="menu"
        aria-label={`${name} filter`}
        className="filter-menu-items absolute top-full left-0 z-20 mt-0.5 flex max-h-[70dvh] min-w-full flex-col overflow-y-auto py-0.5 font-mono text-xs"
      >
        <MenuItem label={head.label} checked={head.checked} onPick={head.pick} />
        <hr className="my-0.5 border-line" />
        {items.map((i) => (
          <MenuItem
            key={i.key}
            label={i.label}
            title={i.title}
            checked={set.has(i.key)}
            onPick={() => toggle(i.key)}
            depth={i.depth}
            color={i.color}
            edge={i.edge}
          />
        ))}
      </div>
    </details>
  )
}

function MenuItem({
  label,
  title,
  checked,
  onPick,
  depth = 0,
  color,
  edge,
}: {
  label: string
  title?: string
  checked: boolean
  onPick: () => void
  depth?: number
  color?: string
  edge?: string
}) {
  return (
    <button
      type="button"
      role="menuitemcheckbox"
      aria-checked={checked}
      title={title}
      onClick={onPick}
      className="filter-menu-item flex items-center gap-1.5 px-2 py-1 text-left whitespace-nowrap"
    >
      <span aria-hidden className="w-[1ch] text-vivid">
        {checked ? '✓' : ''}
      </span>
      {depth > 0 && <span aria-hidden style={{ width: `${depth * 1.5}ch` }} />}
      {color && (
        <span
          aria-hidden
          className="inline-block size-2.5 rounded-[2px]"
          style={{ background: color, boxShadow: `inset 0 0 0 1px ${edge ?? 'transparent'}` }}
        />
      )}
      <span>{label}</span>
      {title && title !== label && <span className="text-faint-fg">{title}</span>}
    </button>
  )
}

/**
 * While a <details> menu is open, a click outside or Escape closes it
 * (Escape returns the focus to the summary).
 */
function useMenuClose(box: RefObject<HTMLDetailsElement | null>, open: boolean) {
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node))
        box.current.removeAttribute('open')
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !box.current?.open) return
      box.current.removeAttribute('open')
      box.current.querySelector('summary')?.focus()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [box, open])
}
