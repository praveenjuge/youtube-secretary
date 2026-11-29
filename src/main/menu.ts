import { app, Menu, shell, type MenuItemConstructorOptions } from 'electron'
import { mainWindow } from './windows'
import { checkForUpdates } from './updater'
import { emit } from './events'

const REPO = 'https://github.com/praveenjuge/youtube-secretary'

function main(): void {
  const w = mainWindow()
  w?.show()
  w?.focus()
}

function go(path: string): void {
  main()
  emit({ type: 'navigate', path })
}

const PAGES: [string, string][] = [
  ['today', 'Today'],
  ['pipeline', 'Pipeline'],
  ['trends', 'Trend Radar'],
  ['comments', 'Comments'],
  ['library', 'Library'],
  ['refresh', 'Refresh Old Videos'],
  ['analytics', 'Analytics'],
  ['competitors', 'Competitors'],
  ['keywords', 'Keywords']
]

/** The standard macOS menu bar, with the app's own commands and shortcuts. */
export function buildMenu(openSettings: () => void): void {
  const template: MenuItemConstructorOptions[] = [
    {
      label: app.name,
      submenu: [
        { role: 'about' },
        { label: 'Check for Updates…', click: () => void checkForUpdates() },
        { type: 'separator' },
        { label: 'Settings…', accelerator: 'Cmd+,', click: openSettings },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' }
      ]
    },
    {
      label: 'File',
      submenu: [
        { label: 'New Idea…', accelerator: 'Cmd+N', click: () => go('pipeline/new-idea') },
        { label: 'Search…', accelerator: 'Cmd+K', click: () => go('palette') },
        { label: 'Plan Recording Day…', accelerator: 'Cmd+Shift+R', click: () => go('pipeline/plan-day') },
        { type: 'separator' },
        { label: 'Sync Channel', accelerator: 'Cmd+R', click: () => go('library/sync') },
        { type: 'separator' },
        { role: 'close' }
      ]
    },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        ...PAGES.map(([page, label], i): MenuItemConstructorOptions => ({ label, accelerator: i < 9 ? `Cmd+${i + 1}` : undefined, click: () => go(page) })),
        { type: 'separator' },
        { role: 'togglefullscreen' },
        ...(app.isPackaged ? [] : ([{ type: 'separator' }, { role: 'reload' }, { role: 'toggleDevTools' }] as MenuItemConstructorOptions[]))
      ]
    },
    { role: 'windowMenu' },
    {
      role: 'help',
      submenu: [
        { label: 'YouTube Secretary on GitHub', click: () => void shell.openExternal(REPO) },
        { label: 'Release Notes', click: () => void shell.openExternal(`${REPO}/releases`) },
        { label: 'Report an Issue…', click: () => void shell.openExternal(`${REPO}/issues/new`) }
      ]
    }
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}
