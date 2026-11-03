import type React from 'react'
import { titleOf, udasOf, type Titles } from './attributes'
import {
  allStatusOf,
  isEnded,
  isOverdue,
  parseDate,
  STATUS_COLUMNS,
  statusOf,
  type AllStatus,
} from './board'
import { dueDayOf } from './filters'
import type { Swatch } from './palette'
import type { Task } from './types'

/**
 * Active (started) tasks: an accent frame on every side and an accent title.
 * Inset, so the column's scroll box cannot clip it.
 */
const ACTIVE_EDGE = 'inset 0 0 0 2px var(--primary)'

type Props = {
  task: Task
  /** The project's colour; none leaves the card grey. */
  swatch?: Swatch
  /** Descriptions by uuid: a UDA pointing at a task shows its description. */
  titles: Titles
  /**
   * Show the status beside the card (the project board, where columns are not
   * statuses): its name set vertically along the card's right edge, outside
   * the card. `pending`, the usual case, is left out.
   */
  showStatus: boolean
  /** The `all` board: statuses no other board shows (`recurring`, old completions) are named too. */
  all?: boolean
  now: Date
  /** Open the detail; `at` is where the click (or the focused card) is, in viewport pixels. */
  onOpen: (at: { x: number; y: number }) => void
  /** Its detail is open. */
  selected: boolean
  /** The flow board: ended cards (completed, deleted) show as a faded frame. */
  fadeEnded?: boolean
}

export function Card({
  task,
  swatch,
  titles,
  showStatus,
  all,
  now,
  onOpen,
  selected,
  fadeEnded,
}: Props) {
  const tags = task.tags ?? []
  const udas = udasOf(task)
  const notes = task.annotations?.length ?? 0
  const state = all ? allStatusOf(task, now) : statusOf(task, now)
  const status = showStatus && state !== 'pending' ? state : undefined
  // A completed task met or missed its date already; only open ones turn red.
  const overdue = task.status === 'pending' && isOverdue(task, now)
  // Completed or deleted: set apart as a frame only, no fill (CSS [data-ended]).
  const ended = fadeEnded === true && isEnded(task)

  const card = (
    <article
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      data-project={swatch ? '' : undefined}
      data-ended={ended ? task.status : undefined}
      aria-label={task.description}
      onClick={(e) => onOpen({ x: e.clientX, y: e.clientY })}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          const r = e.currentTarget.getBoundingClientRect()
          onOpen({ x: r.left, y: r.top })
        }
      }}
      className="card flex shrink-0 cursor-pointer overflow-hidden rounded-[4px] bg-bg-2 focus-visible:outline-1 focus-visible:outline-vivid"
      style={{
        boxShadow: ended
          ? undefined
          : ['var(--lift-shadow)', 'var(--card-ring)', state === 'active' ? ACTIVE_EDGE : '']
              .filter(Boolean)
              .join(', '),
        ...(swatch &&
          ({
            '--project-color': swatch.color,
            '--project-ring': swatch.ring,
            '--project-edge': swatch.edge,
          } as React.CSSProperties)),
      }}
    >
      {/*
        The working-set id, large, in a strip as tall as the card so its extent
        reads at a glance; the number sits at its top. The strip is a dark veil over the card, so it changes with it;
        accent when active. Completed tasks have no id and keep a thin strip.
      */}
      <span
        className={[
          'id-strip flex shrink-0 items-start justify-center pt-2 font-mono leading-none font-semibold tabular-nums',
          task.id > 0 ? 'min-w-[3.2ch] px-1.5 text-[18px]' : 'w-1.5',
          state === 'active' ? 'id-strip-active' : '',
        ].join(' ')}
        aria-label={task.id > 0 ? `id ${task.id}` : undefined}
      >
        {task.id > 0 ? task.id : ''}
      </span>

      <div className="min-w-0 flex-1 px-3 py-2">
        <header className="flex items-center gap-2 font-mono text-[11px] text-muted-fg">
          {task.project && <span className="truncate">{task.project}</span>}
          {task.priority && (
            <span className="ml-auto">
              <Priority value={task.priority} />
            </span>
          )}
        </header>

        <p className="mt-1 leading-snug break-words">{task.description}</p>

        {(tags.length > 0 ||
          udas.length > 0 ||
          notes > 0 ||
          task.wait ||
          task.scheduled ||
          task.due) && (
          <footer className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11px] text-faint-fg">
            {udas.map(([name, value]) => {
              const shown = titleOf(value, titles) ?? value
              return (
                <span key={name} className="max-w-full truncate" title={`${name}:${value}`}>
                  {name}:{shown}
                </span>
              )
            })}
            {tags.map((t) => (
              <span key={t}>+{t}</span>
            ))}
            {task.due && (
              <span
                className={overdue ? 'font-semibold text-error' : undefined}
                title={overdue ? 'overdue' : undefined}
              >
                due:{formatDue(task)}
              </span>
            )}
            {task.scheduled && <span>sched:{formatMinute(task.scheduled)}</span>}
            {task.wait && <span>wait:{formatDay(task.wait)}</span>}
            {notes > 0 && <span title="annotations">[{notes}]</span>}
          </footer>
        )}
      </div>
    </article>
  )

  if (!showStatus) return card
  return (
    <div
      className="card-row flex shrink-0"
      data-project={swatch ? '' : undefined}
      data-ended={ended ? task.status : undefined}
    >
      <div className="min-w-0 flex-1">{card}</div>
      {/* The gutter is kept for every card so the cards line up. Vertical lines
          fill from the right, so its width sets the gap to the card: 2px. */}
      <span
        className={[
          'w-[13px] shrink-0 pt-1.5 font-mono text-[11px] leading-none [writing-mode:vertical-rl]',
          status === 'active' ? 'font-semibold text-primary' : 'side-status',
        ].join(' ')}
        style={
          swatch &&
          ({
            '--project-color': swatch.color,
            '--project-edge': swatch.edge,
          } as React.CSSProperties)
        }
      >
        {status && sideLabel(status)}
      </span>
    </div>
  )
}

/** The word at a card's side, in capitals like Taskwarrior's virtual tags (+ACTIVE, +WAITING). */
function sideLabel(status: AllStatus) {
  return (STATUS_COLUMNS.find((c) => c.key === status)?.title ?? status).toUpperCase()
}

/** H as an outlined chip, so it stands apart from M and L; those are plain text. */
function Priority({ value }: { value: string }) {
  return <span className={value === 'H' ? 'prio-h' : undefined}>{value}</span>
}

function formatDay(value: string) {
  const d = parseDate(value)
  return d ? monthDay(d) : value
}

/**
 * A deadline. Midnight is the end of the day before (`dueDayOf`), so it
 * reads as that day; any other time keeps its `HH:MM`.
 */
function formatDue(task: Task) {
  const d = parseDate(task.due)
  const day = dueDayOf(task)
  if (!d || !day) return task.due
  return d.getHours() === 0 && d.getMinutes() === 0 ? monthDay(day) : formatMinute(task.due!)
}

const monthDay = (d: Date) => `${d.getMonth() + 1}/${d.getDate()}`

/** `M/D HH:MM` in the viewer's zone. */
function formatMinute(value: string) {
  const d = parseDate(value)
  if (!d) return value
  const two = (n: number) => String(n).padStart(2, '0')
  return `${formatDay(value)} ${two(d.getHours())}:${two(d.getMinutes())}`
}
