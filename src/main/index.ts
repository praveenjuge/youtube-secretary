import { app, BrowserWindow, protocol, net, nativeTheme } from 'electron'
import { join, extname } from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { openDb } from './db'
import { registerIpc } from './ipc'
import { startWatcher } from './media'
import { startSecretary, refreshTray } from './secretary'
import { onDataChanged } from './events'

const here = fileURLToPath(new URL('.', import.meta.url))

app.setName('YouTube Secretary')
app.setPath('userData', process.env.YTS_USER_DATA ?? join(app.getPath('appData'), 'YouTube Secretary'))

protocol.registerSchemesAsPrivileged([
  { scheme: 'media', privileges: { secure: true, supportFetchAPI: true, stream: true, bypassCSP: false } }
])

const MEDIA_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.mp4', '.mov', '.m4v', '.webm'])

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 980,
    minHeight: 620,
    show: false,
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 18, y: 18 },
    vibrancy: 'sidebar',
    visualEffectState: 'followWindow',
    backgroundColor: '#00000000',
    webPreferences: {
      preload: join(here, '../preload/index.cjs'),
      sandbox: true,
      contextIsolation: true
    }
  })
  win.once('ready-to-show', () => {
    if (process.env.YTS_E2E !== '1') win.show()
  })
  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else void win.loadFile(join(here, '../renderer/index.html'))
  return win
}

app.whenReady().then(() => {
  nativeTheme.themeSource = 'system'
  openDb(app.getPath('userData'))

  // media://<encoded absolute path> serves local thumbnails, clips and frames to the renderer.
  protocol.handle('media', (req) => {
    const path = decodeURIComponent(new URL(req.url).pathname.replace(/^\/+/, '/'))
    if (!MEDIA_EXT.has(extname(path).toLowerCase())) return new Response('Not allowed', { status: 403 })
    return net.fetch(pathToFileURL(path).toString())
  })

  registerIpc()
  createWindow()
  startWatcher()
  startSecretary()
  onDataChanged(refreshTray)
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
