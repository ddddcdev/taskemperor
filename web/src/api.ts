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
