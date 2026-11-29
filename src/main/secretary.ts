import { app, BrowserWindow, Menu, Notification, Tray, nativeImage } from 'electron'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as db from './db'
import { todayBrief } from './planner'
import { syncComments } from './comments'
import { weeklyReport } from './report'
import { isSignedIn } from './google'
import { rotateTests } from './insights'
import { emit } from './events'

let tray: Tray | null = null
let timer: NodeJS.Timeout | null = null

function show(path?: string): void {
  const w = BrowserWindow.getAllWindows()[0]
  if (!w) return
  w.show()
  w.focus()
  app.dock?.show()
  if (path) emit({ type: 'navigate', path })
}

export function notify(key: string, title: string, body: string, path: string): void {
  if (!db.getSettings().notifications || !Notification.isSupported()) return
  // Once per key per day, so nudges never spam.
  const day = new Date().toDateString()
  if (db.getKv<string>(`notified:${key}`) === day) return
  db.setKv(`notified:${key}`, day)
  const n = new Notification({ title, body, silent: false })
  n.on('click', () => show(path))
  n.show()
}

/** Rebuilds the menu bar item: streak, what's due, comment count, quick actions. */
export function refreshTray(): void {
  if (!tray) return
  const b = todayBrief()
  const next = b.upcoming[0]
  const due = b.toPublish.length + b.toEdit.length
  tray.setTitle(` ${b.progress.long + b.progress.shorts}/${b.progress.goalLong + b.progress.goalShorts}`)
  tray.setToolTip('YouTube Secretary')
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: `This week: ${b.progress.long}/${b.progress.goalLong} long · ${b.progress.shorts}/${b.progress.goalShorts} Shorts`, enabled: false },
      { label: `Streak: ${b.progress.streakWeeks} week${b.progress.streakWeeks === 1 ? '' : 's'}`, enabled: false },
      { label: next ? `Next: ${next.title.slice(0, 40)} · ${new Date(next.scheduledAt!).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' })}` : 'Nothing scheduled', enabled: false },
      { type: 'separator' },
      { label: 'Today', click: () => show('today') },
      { label: 'New idea…', accelerator: 'CommandOrControl+N', click: () => show('pipeline') },
      { label: `Comments to answer (${b.openComments})`, click: () => show('comments') },
      { label: `Waiting on you (${due})`, click: () => show('pipeline') },
      { type: 'separator' },
      { label: 'Quit', role: 'quit' }
    ])
  )
}

export function startTray(): void {
  if (process.env.YTS_E2E === '1') return
  const icon = nativeImage.createFromPath(join(fileURLToPath(new URL('.', import.meta.url)), '../../resources/trayTemplate.png'))
  icon.setTemplateImage(true)
  tray = new Tray(icon)
  tray.on('click', () => tray?.popUpContextMenu())
  refreshTray()
}

/** Background checks: comments, weekly report on Mondays, schedule nudges. Runs every 15 minutes. */
export async function tick(): Promise<void> {
  refreshTray()
  const b = todayBrief()
  if (b.gaps.some((g) => g.startsWith('Nothing is scheduled'))) notify('nothing-scheduled', 'Nothing scheduled this week', 'Pick an idea and plan your next video.', 'pipeline')
  if (b.toPublish.length) notify('ready', `${b.toPublish.length} video${b.toPublish.length > 1 ? 's' : ''} ready to publish`, b.toPublish[0].title, `video/${b.toPublish[0].id}`)
  if (!isSignedIn()) return
  try {
    const last = db.getKv<string>('lastCommentSync')
    if (!last || Date.now() - new Date(last).getTime() > 60 * 60_000) {
      const { newQuestions } = await syncComments()
      if (newQuestions) notify('questions', `${newQuestions} new question${newQuestions > 1 ? 's' : ''} on your videos`, 'Claude has reply drafts ready when you are.', 'comments')
    }
  } catch {
    // offline or quota: try again next tick
  }
  try {
    await rotateTests()
  } catch {
    // try again next tick
  }
  try {
    const monday = new Date().getDay() === 1
    if (monday && db.getKv<string>('lastReportDay') !== new Date().toDateString()) {
      await weeklyReport()
      db.setKv('lastReportDay', new Date().toDateString())
      notify('report', 'Your weekly YouTube report is ready', 'See what worked last week.', 'analytics')
    }
  } catch {
    // try again next tick
  }
  refreshTray()
}

export function startSecretary(): void {
  startTray()
  if (process.env.YTS_E2E === '1') return
  setTimeout(() => void tick(), 10_000)
  timer = setInterval(() => void tick(), 15 * 60_000)
}

export function stopSecretary(): void {
  if (timer) clearInterval(timer)
  tray?.destroy()
}
