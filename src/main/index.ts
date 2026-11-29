import { app, protocol, net, nativeTheme } from 'electron'
import { join, extname } from 'node:path'
import { pathToFileURL } from 'node:url'
import { openDb } from './db'
import { createWindow, openSettings, mainWindow } from './windows'
import { registerIpc } from './ipc'
import { startWatcher } from './media'
import { startSecretary, refreshTray } from './secretary'
import { onDataChanged } from './events'
import { buildMenu } from './menu'
import { startUpdater } from './updater'
import { watchAccent } from './native'

app.setName('YouTube Secretary')
app.setPath('userData', process.env.YTS_USER_DATA ?? join(app.getPath('appData'), 'YouTube Secretary'))

protocol.registerSchemesAsPrivileged([{ scheme: 'media', privileges: { secure: true, supportFetchAPI: true, stream: true, bypassCSP: false } }])

const MEDIA_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.mp4', '.mov', '.m4v', '.webm'])
app.whenReady().then(() => {
  nativeTheme.themeSource = 'system'
  openDb(app.getPath('userData'))

  app.setAboutPanelOptions({
    applicationName: 'YouTube Secretary',
    applicationVersion: app.getVersion(),
    version: '',
    copyright: `© ${new Date().getFullYear()} Praveen Juge`,
    credits: 'Plans, scripts, titles, thumbnails, Shorts, uploads, comments and analytics for your YouTube channel. Powered by Claude.',
    website: 'https://github.com/praveenjuge/youtube-secretary'
  })

  // media://<encoded absolute path> serves local thumbnails, clips and frames to the renderer.
  protocol.handle('media', (req) => {
    const path = decodeURIComponent(new URL(req.url).pathname.replace(/^\/+/, '/'))
    if (!MEDIA_EXT.has(extname(path).toLowerCase())) return new Response('Not allowed', { status: 403 })
    return net.fetch(pathToFileURL(path).toString())
  })

  registerIpc()
  buildMenu(openSettings)
  createWindow()
  startWatcher()
  startSecretary()
  startUpdater()
  watchAccent()
  onDataChanged(refreshTray)
  app.on('activate', () => {
    const main = mainWindow()
    if (main) main.show()
    else createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
