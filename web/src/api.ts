import type { Config } from './palette'
import type { Task } from './types'

/** The tasks, from the `temperor` server, in `task export` shape. */
export async function listTasks(): Promise<Task[]> {
  const res = await fetch('/api/tasks')
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`)
  return (await res.json()) as Task[]
}

/** The config file's contents, as the server read it at start. */
export async function getConfig(): Promise<Config> {
  const res = await fetch('/api/config')
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`)
  return (await res.json()) as Config
}

export type Action = 'start' | 'stop' | 'done' | 'reopen' | 'annotate'

/**
 * Change a task: the server runs `task <uuid> <action>`. The board follows by
 * the live reload, like any other write. Throws with what `task` said.
 */
export async function act(uuid: string, action: Action, text?: string): Promise<void> {
  const res = await fetch(`/api/tasks/${encodeURIComponent(uuid)}/${action}`, {
    method: 'POST',
    // The header marks the board's own page: the server refuses writes without it.
    headers: { 'content-type': 'application/json', 'x-taskemperor': '1' },
    body: JSON.stringify(text === undefined ? {} : { text }),
  })
  if (!res.ok) throw new Error((await res.text()) || `${res.status}`)
}
