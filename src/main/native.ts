import { Menu, BrowserWindow, clipboard, dialog, shell, systemPreferences } from 'electron'
import * as db from './db'
import { emit, changed } from './events'
import { STAGES, STAGE_LABELS } from '@shared/types'

/** macOS accent color as #rrggbb (follows System Settings › Appearance). */
export function accentColor(): string {
  return `#${systemPreferences.getAccentColor().slice(0, 6)}`
}

export function watchAccent(): void {
  systemPreferences.on('accent-color-changed', () => emit({ type: 'accent', color: accentColor() }))
}

/** Native right-click menu for a video, anywhere it's listed. */
export function videoMenu(videoId: string, win: BrowserWindow | null): void {
  const v = db.getVideo(videoId)
  if (!v) return
  const go = (tab?: string): void => emit({ type: 'navigate', path: `video/${v.id}${tab ? `/${tab}` : ''}` })
  const menu = Menu.buildFromTemplate([
    { label: 'Open', click: () => go() },
    { label: 'Open Script', click: () => go('script') },
    { label: 'Edit Title & Description', click: () => go('metadata') },
    { type: 'separator' },
    ...(v.youtubeId
      ? [
          { label: 'Open on YouTube', click: () => void shell.openExternal(`https://www.youtube.com/watch?v=${v.youtubeId}`) },
          { label: 'Open in YouTube Studio', click: () => void shell.openExternal(`https://studio.youtube.com/video/${v.youtubeId}/edit`) },
          { label: 'Copy Link', click: () => clipboard.writeText(`https://youtu.be/${v.youtubeId}`) }
        ]
      : []),
    { label: 'Copy Title', click: () => clipboard.writeText(v.title) },
    ...(v.filePath ? [{ label: 'Show File in Finder', click: () => shell.showItemInFolder(v.filePath!) }] : []),
    ...(!v.youtubeId
      ? [
          { type: 'separator' as const },
          {
            label: 'Move to',
            submenu: STAGES.filter((s) => s !== 'published').map((s) => ({
              label: STAGE_LABELS[s],
              type: 'radio' as const,
              checked: v.stage === s,
              click: () => {
                db.updateVideo(v.id, { stage: s })
                changed('videos')
              }
            }))
          },
          { type: 'separator' as const },
          {
            label: 'Delete Draft…',
            click: async () => {
              const opts = { type: 'warning' as const, message: `Delete “${v.title}”?`, detail: 'This removes the draft from the app. Your video file stays where it is.', buttons: ['Delete', 'Cancel'], defaultId: 1, cancelId: 1 }
              const { response } = win ? await dialog.showMessageBox(win, opts) : await dialog.showMessageBox(opts)
              if (response === 0) {
                db.deleteVideo(v.id)
                changed('videos')
              }
            }
          }
        ]
      : [])
  ])
  menu.popup(win ? { window: win } : {})
}
