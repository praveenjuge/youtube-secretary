import { app, dialog, BrowserWindow } from 'electron'
import electronUpdater from 'electron-updater'
import { emit } from './events'
import type { UpdateState } from '@shared/types'

const { autoUpdater } = electronUpdater

let state: UpdateState = { status: 'idle', version: app.getVersion(), available: null, progress: 0, error: null, checkedAt: null }
let manual = false

function set(patch: Partial<UpdateState>): void {
  state = { ...state, ...patch }
  emit({ type: 'update', state })
}

export function updateState(): UpdateState {
  return state
}

/**
 * Updates come from GitHub Releases (the publish config in package.json). They download in
 * the background and install when you restart, or right away if you choose to.
 */
export function startUpdater(): void {
  if (!app.isPackaged || process.env.YTS_E2E === '1') return
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.on('checking-for-update', () => set({ status: 'checking', error: null }))
  autoUpdater.on('update-not-available', () => {
    set({ status: 'idle', checkedAt: new Date().toISOString() })
    if (manual) void dialog.showMessageBox({ type: 'info', message: 'You’re up to date', detail: `YouTube Secretary ${app.getVersion()} is the latest version.` })
    manual = false
  })
  autoUpdater.on('update-available', (info) => set({ status: 'downloading', available: info.version, progress: 0 }))
  autoUpdater.on('download-progress', (p) => set({ progress: p.percent / 100 }))
  autoUpdater.on('update-downloaded', async (info) => {
    set({ status: 'ready', available: info.version, progress: 1, checkedAt: new Date().toISOString() })
    const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
    const opts = {
      type: 'info' as const,
      message: `YouTube Secretary ${info.version} is ready`,
      detail: 'Restart now to update, or it will install the next time you quit.',
      buttons: ['Restart Now', 'Later'],
      defaultId: 0,
      cancelId: 1
    }
    const { response } = win ? await dialog.showMessageBox(win, opts) : await dialog.showMessageBox(opts)
    if (response === 0) autoUpdater.quitAndInstall()
    manual = false
  })
  autoUpdater.on('error', (err) => {
    set({ status: 'error', error: err.message, checkedAt: new Date().toISOString() })
    if (manual) void dialog.showMessageBox({ type: 'warning', message: 'Couldn’t check for updates', detail: err.message })
    manual = false
  })
  void autoUpdater.checkForUpdates().catch(() => undefined)
  setInterval(() => void autoUpdater.checkForUpdates().catch(() => undefined), 4 * 60 * 60_000)
}

export async function checkForUpdates(): Promise<UpdateState> {
  if (!app.isPackaged) {
    set({ status: 'error', error: 'Updates only work in the installed app.' })
    return state
  }
  if (state.status === 'ready') {
    autoUpdater.quitAndInstall()
    return state
  }
  manual = true
  await autoUpdater.checkForUpdates().catch((err: Error) => set({ status: 'error', error: err.message }))
  return state
}
