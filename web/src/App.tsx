import { useEffect, useMemo, useState } from 'react'
import { udaNames } from './attributes'
import { buildColumns, tagsOf, type GroupBy, type SortBy } from './board'
import { Card } from './Card'
import { FilterMenu } from './FilterMenu'
import { FlowBoard } from './FlowBoard'
import {
  attributeFromQuery,
  boardFromQuery,
  comparePaths,
  DUE_CHIPS,
  duesFromQuery,
  matchesDues,
  matchesProjects,
  matchesTags,
  NO_PROJECT,
  paramFromBoard,
  paramFromDues,
  paramFromProjects,
  paramFromSort,
  paramFromStatuses,
  paramFromTags,
  projectKeyOf,
  projectPaths,
  projectsFromQuery,
  sortFromQuery,
  STATUS_CHIPS,
  statusesFromQuery,
  statusKeyOf,
  tagsFromQuery,
} from './filters'
import { coloring, rootOf } from './palette'
import { PRIORITY_CHIPS, paramFromPriorities, prioritiesFromQuery, priorityKeyOf } from './priority'
import { TaskDetail } from './TaskDetail'
import { ThemePanel } from './ThemePanel'
import { applyTheme, loadTheme, saveTheme, type Theme } from './theme'
import type { Task } from './types'
import { useTasks, type Live } from './useTasks'
import { applyWidth, loadWidth, saveWidth } from './width'
import { WidthHandle } from './WidthHandle'

const GROUPS: GroupBy[] = ['project', 'status', 'tag', 'attribute', 'all', 'flow']
const SORTS: { key: SortBy; label: string; title: string }[] = [
  { key: 'priority', label: 'pri', title: 'priority, then due (the queue order)' },
  { key: 'updated', label: 'upd', title: 'latest modified first' },
  { key: 'entry', label: 'ent', title: 'oldest entry first (the id order, ended tasks included)' },
]
const BEFORE_LOAD = new Date(0)

export function App() {
  const { tasks, config, error, loadedAt, live } = useTasks()
  const [groupBy, setGroupBy] = useState(() => boardFromQuery(window.location.search))
  // The attribute board's UDA; the first one on the tasks until one is picked.
  const [attribute, setAttribute] = useState(() => attributeFromQuery(window.location.search))
  // Tags the cards must carry one of; none set shows all. Kept in the page's
  // query, as every filter, so a bookmark or an installed shortcut is a view.
  const [tagSet, setTagSet] = useState(() => tagsFromQuery(window.location.search))
  // Top-level projects the cards must be under one of; none set shows all.
  const [projects, setProjects] = useState(() => projectsFromQuery(window.location.search))
  // The priorities (H, M, L, none) whose cards show; in the query too.
  const [priorities, setPriorities] = useState(() => prioritiesFromQuery(window.location.search))
  // The statuses (the word at a card's side) whose cards show; in the query too.
  const [statuses, setStatuses] = useState(() => statusesFromQuery(window.location.search))
  // Due toggles; none set shows every card. In the query too.
  const [dues, setDues] = useState(() => duesFromQuery(window.location.search))
  // Card order within a column; in the query too.
  const [sortBy, setSortBy] = useState(() => sortFromQuery(window.location.search))
  useEffect(() => {
    const params = [
      paramFromBoard(groupBy, attribute),
      paramFromSort(sortBy),
      paramFromProjects(projects),
      paramFromPriorities(priorities),
      paramFromStatuses(statuses),
      paramFromDues(dues),
      paramFromTags(tagSet),
    ]
      .filter(Boolean)
      .join('&')
    const query = params ? `?${params}` : ''
    if (query !== window.location.search) {
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${query}${window.location.hash}`,
      )
    }
  }, [groupBy, attribute, sortBy, projects, priorities, statuses, dues, tagSet])
  const [theme, setTheme] = useState<Theme>(loadTheme)
  const [themeOpen, setThemeOpen] = useState(false)
  // By uuid, so the open detail follows live reloads.
  const [open, setOpen] = useState<{ uuid: string; at: { x: number; y: number } }>()

  useEffect(() => applyTheme(theme), [theme])
  const [width, setWidth] = useState(loadWidth)
  useEffect(() => {
    applyWidth(width)
    saveWidth(width)
  }, [width])
  const changeTheme = (t: Theme) => {
    setTheme(t)
    saveTheme(t)
  }

  // "Now" is the moment of the last load, so a board is a consistent snapshot.
  const now = loadedAt ?? BEFORE_LOAD
  const colors = useMemo(
    () => coloring(config, [...tasks.map((t) => t.project ?? ''), ...projects]),
    [config, tasks, projects],
  )
  const titles = useMemo(() => new Map(tasks.map((t) => [t.uuid, t.description])), [tasks])
  const attributes = useMemo(() => udaNames(tasks), [tasks])
  const attr = attribute ?? attributes[0]
  const columns = useMemo(
    () =>
      buildColumns(tasks, groupBy, now, {
        projectRank: colors.rank,
        keep: (t) =>
          matchesTags(t, tagSet) &&
          matchesProjects(t, projects) &&
          priorities.has(priorityKeyOf(t)) &&
          statuses.has(statusKeyOf(t, now) ?? '') &&
          matchesDues(t, dues, now),
        sortBy,
        attribute: attr,
        titles,
      }),
    [
      tasks,
      groupBy,
      now,
      colors,
      tagSet,
      projects,
      priorities,
      statuses,
      dues,
      sortBy,
      attr,
      titles,
    ],
  )
  // Projects in the tasks and their parents, plus any set from the query: a
  // tree in column order (top-level by rank, then by path), each in its own colour.
  const projectItems = useMemo(() => {
    const paths = projectPaths([...tasks.map(projectKeyOf), ...projects])
    paths.sort((a, b) =>
      a === NO_PROJECT
        ? 1
        : b === NO_PROJECT
          ? -1
          : colors.rank(rootOf(a)) - colors.rank(rootOf(b)) || comparePaths(a, b),
    )
    return paths.map((path) => {
      const swatch = path === NO_PROJECT ? undefined : colors.swatchOf(path)
      const depth = path === NO_PROJECT ? 0 : path.split('.').length - 1
      return {
        key: path,
        label: path === NO_PROJECT ? '(none)' : path,
        title: path === NO_PROJECT ? 'no project' : `project:${path}`,
        depth,
        color: swatch?.color,
        edge: swatch?.edge,
      }
    })
  }, [tasks, projects, colors])
  // Tags in the tasks, plus any set from the query that no task carries now.
  const tagItems = useMemo(
    () =>
      [...new Set([...tagsOf(tasks), ...tagSet])].sort().map((t) => ({
        key: t,
        label: `+${t}`,
        title: `+${t}`,
      })),
    [tasks, tagSet],
  )
  // The flow board lays out afresh on a new view or on `reflow`, else its cards stay put.
  const [reflows, setReflows] = useState(0)
  const flowKey = [sortBy, projects, priorities, statuses, dues, tagSet]
    .map((v) => (typeof v === 'string' ? v : [...v].sort().join()))
    .concat(String(reflows))
    .join('|')
  const openTask = open ? tasks.find((t) => t.uuid === open.uuid) : undefined
  const swatchOf = (t: Task) => colors.swatchOf(t.project ?? '')

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-bg-darker px-4 py-2">
        <h1 className="font-display text-lg font-semibold tracking-tight">Taskemperor</h1>
        <div className="flex font-mono text-xs" role="group" aria-label="group by">
          {GROUPS.map((g) => (
            <button
              key={g}
              type="button"
              aria-pressed={groupBy === g}
              onClick={() => {
                setGroupBy(g)
                // The flow board reads latest first.
                if (g === 'flow' && groupBy !== 'flow') setSortBy('updated')
              }}
              className="toggle px-2.5 py-1 not-first:-ml-px"
            >
              {g}
            </button>
          ))}
        </div>
        {groupBy === 'attribute' && (
          <select
            aria-label="attribute"
            title="the user-defined attribute whose values make the columns"
            value={attr ?? ''}
            onChange={(e) => setAttribute(e.target.value)}
            className="btn px-2 py-1 font-mono text-xs"
          >
            {attributes.length === 0 && <option value="">(no UDA in the tasks)</option>}
            {attributes.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        )}
        {groupBy === 'flow' && (
          <div className="flex font-mono text-xs" role="group" aria-label="sort">
            {SORTS.map((s) => (
              <button
                key={s.key}
                type="button"
                title={s.title}
                aria-pressed={sortBy === s.key}
                onClick={() => setSortBy(s.key)}
                className="toggle px-2.5 py-1 not-first:-ml-px"
              >
                {s.label}
              </button>
            ))}
          </div>
        )}
        {groupBy === 'flow' && (
          <button
            type="button"
            title="lay the flow board out again in the current order"
            onClick={() => setReflows((n) => n + 1)}
            className="btn px-2 py-0.5 font-mono text-xs"
          >
            reflow
          </button>
        )}
        {/* Filters: multi-select drop-downs. */}
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="filters">
          <FilterMenu
            name="project"
            items={projectItems}
            set={projects}
            onChange={setProjects}
            mode="match"
          />
          <FilterMenu
            name="pri"
            items={PRIORITY_CHIPS}
            set={priorities}
            onChange={setPriorities}
            mode="show"
          />
          <FilterMenu
            name="status"
            items={STATUS_CHIPS}
            set={statuses}
            onChange={setStatuses}
            mode="show"
          />
          <FilterMenu name="due" items={DUE_CHIPS} set={dues} onChange={setDues} mode="match" />
          <FilterMenu name="tag" items={tagItems} set={tagSet} onChange={setTagSet} mode="match" />
        </div>
        <div className="ml-auto flex items-center gap-3 font-mono text-[11px] text-muted-fg">
          <LiveDot live={live} />
          {loadedAt && <span>{loadedAt.toLocaleTimeString()}</span>}
          <button
            type="button"
            aria-pressed={themeOpen}
            onClick={() => setThemeOpen((o) => !o)}
            className="btn px-2 py-0.5 aria-pressed:border-vivid"
          >
            color
          </button>
        </div>
      </header>
      {themeOpen && <ThemePanel theme={theme} onChange={changeTheme} />}
      {error && (
        <p className="border-b border-line px-4 py-1 font-mono text-xs text-error">{error}</p>
      )}

      {groupBy === 'flow' ? (
        <FlowBoard
          tasks={columns[0]?.tasks ?? []}
          resetKey={flowKey}
          at={sortBy === 'updated' ? 'head' : 'tail'}
          width={width}
          onWidth={setWidth}
          renderCard={(t) => (
            <Card
              task={t}
              swatch={swatchOf(t)}
              titles={titles}
              showStatus
              fadeEnded
              now={now}
              onOpen={(at) => setOpen({ uuid: t.uuid, at })}
              selected={open?.uuid === t.uuid}
            />
          )}
        />
      ) : (
        <main className="flex min-h-0 flex-1 snap-x scroll-px-2 gap-2 overflow-x-auto p-2">
          {columns.map((col) => (
            <section
              key={col.key}
              className="relative flex min-h-0 w-[min(85vw,var(--card-width))] shrink-0 snap-start flex-col"
            >
              <WidthHandle width={width} onChange={setWidth} />
              <h2 className="mb-2 flex items-baseline gap-2 px-1 font-mono text-xs text-muted-fg">
                <span className="truncate text-fg" title={col.title}>
                  {col.title}
                </span>
                <span>{col.tasks.length}</span>
              </h2>
              <div className="flex flex-col gap-1 overflow-y-auto pt-0.5 pr-1.5 pb-6 pl-0.5">
                {col.tasks.map((t) => (
                  <Card
                    key={t.uuid}
                    task={t}
                    swatch={swatchOf(t)}
                    titles={titles}
                    showStatus={groupBy !== 'status'}
                    all={groupBy === 'all'}
                    now={now}
                    onOpen={(at) => setOpen({ uuid: t.uuid, at })}
                    selected={open?.uuid === t.uuid}
                  />
                ))}
              </div>
            </section>
          ))}
        </main>
      )}

      {openTask && (
        <TaskDetail
          key={openTask.uuid}
          task={openTask}
          at={open!.at}
          titles={titles}
          writable={config.writable === true}
          onClose={() => setOpen(undefined)}
        />
      )}
    </div>
  )
}

function LiveDot({ live }: { live: Live }) {
  const tone = live === 'live' ? 'bg-sep' : live === 'offline' ? 'bg-error' : 'bg-faint-fg'
  return (
    <span className="flex items-center gap-1.5" title="reloads on every replica write">
      <span className={`inline-block size-2 rounded-full ${tone}`} />
      {live}
    </span>
  )
}
