import { useCallback, useEffect, useState } from 'react'
import { getConfig, listTasks } from './api'
import { EMPTY_CONFIG, type Config } from './palette'
import type { Task } from './types'

/** 'connecting' until the event stream opens, then 'live', or 'offline' when it drops. */
export type Live = 'connecting' | 'live' | 'offline'

/**
 * Load the tasks and keep them current: reload on every replica write the
 * server reports (`/api/events`). EventSource reconnects by itself; after a
 * reconnect the list is reloaded too, since writes may have been missed.
 */
export function useTasks() {
  const [tasks, setTasks] = useState<Task[]>([])
  const [config, setConfig] = useState<Config>(EMPTY_CONFIG)
  const [error, setError] = useState<string>()
  const [loadedAt, setLoadedAt] = useState<Date>()
  const [live, setLive] = useState<Live>('connecting')

  const load = useCallback(async () => {
    try {
      setTasks(await listTasks())
      setError(undefined)
      setLoadedAt(new Date())
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [])

  useEffect(() => {
    void getConfig().then(setConfig, (e: unknown) =>
      setError(e instanceof Error ? e.message : String(e)),
    )
    const source = new EventSource('/api/events')
    source.onopen = () => {
      setLive('live')
      void load()
    }
    source.onerror = () => setLive('offline')
    source.addEventListener('changed', () => void load())
    return () => source.close()
  }, [load])

  return { tasks, config, error, loadedAt, live }
}
