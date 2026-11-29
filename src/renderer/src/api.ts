import { useCallback, useEffect, useState } from 'react'
import type { Api, Bridge } from '@shared/api'
import type { AppEvent } from '@shared/types'

declare global {
  interface Window {
    bridge: Bridge
  }
}

/** Typed proxy over the IPC bridge: api.listVideos() -> main process handler. */
export const api = new Proxy({} as Api, {
  get: (_t, method: string) => (...args: unknown[]) =>
    (window.bridge.invoke as (m: string, ...a: unknown[]) => Promise<unknown>)(method, ...args)
}) as Api

export const fileUrl = (path: string): string => window.bridge.fileUrl(path)

export function useEvent(cb: (e: AppEvent) => void): void {
  useEffect(() => window.bridge.onEvent(cb), [cb])
}

/** Loads data and reloads it whenever the main process reports a change in one of `scopes`. */
export function useData<T>(load: () => Promise<T>, scopes: string[], deps: unknown[] = []): {
  data: T | undefined
  error: string | null
  reload: () => void
} {
  const [data, setData] = useState<T>()
  const [error, setError] = useState<string | null>(null)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const reload = useCallback(() => {
    load().then(
      (d) => {
        setData(d)
        setError(null)
      },
      (e: Error) => setError(cleanError(e))
    )
  }, deps)
  useEffect(reload, [reload])
  const key = scopes.join(',')
  useEvent(
    useCallback(
      (e: AppEvent) => {
        if (e.type === 'data-changed' && key.split(',').includes(e.scope)) reload()
      },
      [key, reload]
    )
  )
  return { data, error, reload }
}

export function cleanError(e: unknown): string {
  const msg = (e as Error)?.message ?? String(e)
  return msg.replace(/^Error invoking remote method 'api': (Error: )?/, '')
}
