import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { act, type Action } from './api'
import { titleOf, type Titles } from './attributes'
import { detailRows, formatDateTime, taskRef } from './detail'
import type { Task } from './types'

type Props = {
  task: Task
  /** Viewport point the dialog opens from (the click). */
  at: { x: number; y: number }
  /** Descriptions by uuid: a value that names a task shows its description too. */
  titles: Titles
  /** The server takes changes: show the actions. */
  writable: boolean
  onClose: () => void
}

/** Everything about one task, in a modal dialog. Esc, the close button or a click outside closes it. */
export function TaskDetail({ task, at, titles, writable, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null)

  // Open at the click, its top-left corner on the point, pushed back inside
  // the viewport (16px gutter) when it would overflow.
  useLayoutEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (!dialog.open) dialog.showModal()
    const { width, height } = dialog.getBoundingClientRect()
    dialog.style.left = `${clamp(at.x, GUTTER, window.innerWidth - width - GUTTER)}px`
    dialog.style.top = `${clamp(at.y, GUTTER, window.innerHeight - height - GUTTER)}px`
  }, [at])

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        // A click on the backdrop lands on the dialog element itself.
        if (e.target === e.currentTarget) ref.current?.close()
      }}
      className="detail fixed m-0 w-[min(560px,calc(100vw-32px))] rounded-[8px] bg-bg-darker p-0 text-fg"
    >
      <div className="flex max-h-[85dvh] flex-col">
        <header className="flex items-center gap-3 border-b border-line px-4 py-2 font-mono text-xs text-muted-fg">
          {task.id > 0 && <span className="text-fg">{task.id}</span>}
          <CopyText text={taskRef(task)} />
          <button
            type="button"
            className="btn ml-auto px-2 py-0.5"
            onClick={() => ref.current?.close()}
          >
            close
          </button>
        </header>

        <div className="overflow-y-auto px-4 py-3">
          <p className="text-base leading-snug break-words">{task.description}</p>

          <table className="mt-3 w-full border-collapse text-sm">
            <tbody>
              {detailRows(task).map(({ name, value }) => {
                const title = titleOf(value, titles)
                return (
                  <tr key={name} className="align-top">
                    <th className="w-28 py-0.5 pr-3 text-left font-mono text-xs font-normal text-muted-fg">
                      {name}
                    </th>
                    <td className="py-0.5 break-all">
                      {title ? (
                        <>
                          {title} <span className="font-mono text-xs text-faint-fg">{value}</span>
                        </>
                      ) : (
                        value
                      )}
                    </td>
                  </tr>
                )
              })}
              <tr className="align-top">
                <th className="w-28 py-0.5 pr-3 text-left font-mono text-xs font-normal text-muted-fg">
                  uuid
                </th>
                <td className="py-0.5 font-mono text-xs break-all select-all">{task.uuid}</td>
              </tr>
            </tbody>
          </table>

          {task.annotations && task.annotations.length > 0 && (
            <section className="mt-4">
              <h3 className="font-mono text-xs text-muted-fg">annotations</h3>
              <ul className="mt-1 flex flex-col gap-1.5">
                {task.annotations.map((a) => (
                  <li key={a.entry} className="text-sm leading-snug">
                    <span className="mr-2 font-mono text-xs text-faint-fg">
                      {formatDateTime(a.entry)}
                    </span>
                    <span className="break-words">{a.description}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
        {writable && <Actions task={task} />}
      </div>
    </dialog>
  )
}

/**
 * Changes to the task, each one `task <uuid> <action>` on the server: start
 * or stop and done on a pending task, reopen (back to pending) on a completed
 * or deleted one, and an annotation (Enter adds it) on any but a deleted one.
 * What `task` says on a failure shows below.
 */
function Actions({ task }: { task: Task }) {
  const [busy, setBusy] = useState<Action>()
  const [error, setError] = useState<string>()
  const [note, setNote] = useState('')
  const open = task.status === 'pending'
  const ended = task.status === 'completed' || task.status === 'deleted'

  const run = async (action: Action, text?: string) => {
    setBusy(action)
    setError(undefined)
    try {
      await act(task.uuid, action, text)
      if (action === 'annotate') setNote('')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(undefined)
    }
  }

  return (
    <footer className="border-t border-line px-4 py-2 font-mono text-xs">
      <div className="flex flex-wrap items-center gap-2">
        {open && (
          <>
            <button
              type="button"
              className="btn px-2 py-0.5"
              disabled={busy !== undefined}
              onClick={() => void run(task.start ? 'stop' : 'start')}
              title={task.start ? 'task stop' : 'task start'}
            >
              {task.start ? 'stop' : 'start'}
            </button>
            <button
              type="button"
              className="btn px-2 py-0.5"
              disabled={busy !== undefined}
              onClick={() => void run('done')}
              title="task done"
            >
              done
            </button>
          </>
        )}
        {ended && (
          <button
            type="button"
            className="btn px-2 py-0.5"
            disabled={busy !== undefined}
            onClick={() => void run('reopen')}
            title="task modify status:pending"
          >
            reopen
          </button>
        )}
        {task.status !== 'deleted' && (
          <form
            className="flex min-w-48 flex-1 items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              if (note.trim()) void run('annotate', note)
            }}
          >
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="annotate"
              aria-label="annotation"
              disabled={busy !== undefined}
              className="field min-w-0 flex-1 px-2 py-0.5 placeholder:text-faint-fg"
            />
            <button
              type="submit"
              className="btn px-2 py-0.5"
              disabled={busy !== undefined || !note.trim()}
              title="task annotate"
            >
              add
            </button>
          </form>
        )}
        {busy && <span className="text-faint-fg">{busy}…</span>}
      </div>
      {error && <p className="mt-1.5 break-words whitespace-pre-wrap text-error">{error}</p>}
    </footer>
  )
}

const GUTTER = 16

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max))

/**
 * Text to copy (`task 1a2b3c4d`): a click copies it and selects it, a quiet
 * "copied" answers. Selecting it by hand still works.
 */
function CopyText({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1200)
    return () => clearTimeout(timer)
  }, [copied])
  return (
    <span className="flex items-baseline gap-2">
      <span
        className="select-all hover:text-fg"
        title="click to copy"
        onClick={(e) => {
          getSelection()?.selectAllChildren(e.currentTarget)
          navigator.clipboard?.writeText(text).then(
            () => setCopied(true),
            () => {},
          )
        }}
      >
        {text}
      </span>
      {copied && <span className="text-faint-fg">copied</span>}
    </span>
  )
}
