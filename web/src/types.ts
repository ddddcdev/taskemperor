/**
 * One element of `task export` (the fields Taskemperor reads by name).
 * User-defined attributes come along as further string fields; see attributes.ts.
 */
export type Task = {
  uuid: string
  id: number
  description: string
  status: 'pending' | 'completed' | 'deleted' | 'recurring' | string
  entry?: string
  modified?: string
  start?: string
  end?: string
  wait?: string
  due?: string
  /** Taskwarrior `scheduled`: the earliest start. */
  scheduled?: string
  project?: string
  priority?: 'H' | 'M' | 'L' | string
  tags?: string[]
  annotations?: { entry: string; description: string }[]
  depends?: string[]
}
