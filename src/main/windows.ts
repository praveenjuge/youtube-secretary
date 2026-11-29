import { BrowserWindow, screen } from 'electron'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getKv, setKv } from './db'

const here = fileURLToPath(new URL('.', import.meta.url))
const isTest = process.env.YTS_E2E === '1'
const preload = join(here, '../preload/index.cjs')

function load(win: BrowserWindow, hash = ''): void {
  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(`${process.env.ELECTRON_RENDERER_URL}${hash ? `#${hash}` : ''}`)
  else void win.loadFile(join(here, '../renderer/index.html'), hash ? { hash } : undefined)
}

type Bounds = { x: number; y: number; width: number; height: number }

/** Reopens where you left it, as long as that spot is still on a connected display. */
function savedBounds(): Partial<Bounds> {
  const b = getKv<Bounds>('windowBounds')
  if (!b) return { width: 1320, height: 860 }
  const visible = screen.getAllDisplays().some((d) => b.x >= d.workArea.x - 50 && b.y >= d.workArea.y - 50 && b.x < d.workArea.x + d.workArea.width && b.y < d.workArea.y + d.workArea.height)
  return visible ? b : { width: b.width, height: b.height }
}

export function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    ...savedBounds(),
    minWidth: 1000,
    minHeight: 640,
    show: false,
    title: 'YouTube Secretary',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 18, y: 18 },
    vibrancy: 'sidebar',
    visualEffectState: 'followWindow',
    backgroundColor: '#00000000',
    webPreferences: { preload, sandbox: true, contextIsolation: true }
  })
  win.once('ready-to-show', () => !isTest && win.show())
  const save = (): void => {
    if (!win.isDestroyed() && !win.isFullScreen() && !win.isMinimized()) setKv('windowBounds', win.getBounds())
  }
  win.on('resized', save)
  win.on('moved', save)
  load(win)
  return win
}

let settingsWin: BrowserWindow | null = null

/** One Settings window, like every Mac app (⌘,). */
export function openSettings(): void {
  if (settingsWin && !settingsWin.isDestroyed()) {
    settingsWin.show()
    settingsWin.focus()
    return
  }
  settingsWin = new BrowserWindow({
    width: 760,
    height: 620,
    minWidth: 680,
    minHeight: 480,
    show: false,
    title: 'Settings',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 16, y: 16 },
    fullscreenable: false,
    minimizable: false,
    vibrancy: 'window',
    backgroundColor: '#00000000',
    webPreferences: { preload, sandbox: true, contextIsolation: true }
  })
  settingsWin.once('ready-to-show', () => !isTest && settingsWin?.show())
  settingsWin.on('closed', () => (settingsWin = null))
  load(settingsWin, 'settings')
}


export function mainWindow(): BrowserWindow | undefined {
  return BrowserWindow.getAllWindows().find((w) => w !== settingsWin && !w.isDestroyed())
}
