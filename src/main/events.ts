import { BrowserWindow } from 'electron'
import type { AppEvent, Job } from '@shared/types'
import { uid } from './db'

export function emit(e: AppEvent): void {
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('app-event', e)
}

const listeners: (() => void)[] = []
let pendingRefresh: NodeJS.Timeout | null = null

/** Main-process listeners (the menu bar) that want to know when data changes. Debounced. */
export function onDataChanged(fn: () => void): void {
  listeners.push(fn)
}

export function changed(scope: Extract<AppEvent, { type: 'data-changed' }>['scope']): void {
  emit({ type: 'data-changed', scope })
  if (pendingRefresh) clearTimeout(pendingRefresh)
  pendingRefresh = setTimeout(() => listeners.forEach((fn) => fn()), 500)
}

/** Runs a long task and reports progress to the renderer as a Job. */
export async function runJob<T>(label: string, fn: (report: (progress: number, detail?: string) => void) => Promise<T>): Promise<T> {
  const job: Job = { id: uid(), label, progress: 0, status: 'running', detail: '' }
  emit({ type: 'job', job })
  try {
    const result = await fn((progress, detail = '') => emit({ type: 'job', job: { ...job, progress, detail } }))
    emit({ type: 'job', job: { ...job, progress: 1, status: 'done' } })
    return result
  } catch (err) {
    emit({ type: 'job', job: { ...job, status: 'error', detail: (err as Error).message } })
    throw err
  }
}
