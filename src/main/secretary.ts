import { app, BrowserWindow, Menu, Notification, Tray, nativeImage } from 'electron'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as db from './db'
import { todayBrief } from './planner'
import { syncComments } from './comments'
import { weeklyReport } from './report'
import { isSignedIn } from './google'
import { rotateTests } from './insights'
import { scanTrends } from './trends'
import { recordingSlot } from './reminders'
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
  try {
    const slot = await recordingSlot()
    if (slot?.at && slot.video) {
      const mins = (new Date(slot.at).getTime() - Date.now()) / 60_000
      const time = new Date(slot.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
      if (mins <= 20 && mins >= -30)
        notify('record', `${slot.source === 'calendar' ? `You have a free hour at ${time}` : `It's ${time}, your recording time`}`, `Record “${slot.video.title}”. ${slot.urgency.level >= 2 ? slot.urgency.message : ''}`.trim(), `video/${slot.video.id}`)
    }
    if (slot?.urgency.staleTitles.length)
      notify('stale', 'Finished recordings are waiting', `“${slot.urgency.staleTitles[0]}” has been sitting for a few days. Edit or publish it?`, 'pipeline')
  } catch {
    // calendar not available: try next tick
  }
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
    if (db.getKv<string>('lastTrendDay') !== new Date().toDateString()) {
      db.setKv('lastTrendDay', new Date().toDateString())
      const found = await scanTrends()
      if (found.length) notify('trends', `${found.length} new things in your topics`, found[0].title, 'trends')
    }
  } catch {
    // offline: try tomorrow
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
