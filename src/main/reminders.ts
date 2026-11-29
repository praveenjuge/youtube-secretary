import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { app } from 'electron'
import * as db from './db'
import type { RecordingSlot, Video } from '@shared/types'

const run = promisify(execFile)

interface CalEvent {
  start: Date
  end: Date
}

const HELPER_PLIST = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>com.praveenjuge.youtube-secretary.calendar</string>
<key>CFBundleName</key><string>YouTube Secretary Calendar</string>
<key>CFBundleExecutable</key><string>CalendarHelper</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
<key>LSUIElement</key><true/>
<key>NSCalendarsFullAccessUsageDescription</key><string>YouTube Secretary checks your calendar to find a free hour to record.</string>
</dict></plist>`

let building: Promise<string> | null = null

/** Builds the EventKit helper app once (needs the Xcode command line tools). Concurrent callers share one build. */
function helperApp(): Promise<string> {
  building ??= buildHelper().finally(() => {
    building = null
  })
  return building
}

async function buildHelper(): Promise<string> {
  const appDir = join(app.getPath('userData'), 'bin', 'CalendarHelper.app')
  const exe = join(appDir, 'Contents', 'MacOS', 'CalendarHelper')
  if (existsSync(exe)) return appDir
  const source = join(fileURLToPath(new URL('.', import.meta.url)), '../../resources/CalendarHelper.swift')
  mkdirSync(join(appDir, 'Contents', 'MacOS'), { recursive: true })
  writeFileSync(join(appDir, 'Contents', 'Info.plist'), HELPER_PLIST)
  try {
    await run('xcrun', ['swiftc', '-O', source, '-o', exe, '-framework', 'EventKit'], { timeout: 180_000 })
    await run('codesign', ['--force', '--sign', '-', appDir])
  } catch (err) {
    rmSync(appDir, { recursive: true, force: true })
    throw new Error(`Could not build the calendar helper (install Xcode command line tools with: xcode-select --install). ${(err as Error).message}`)
  }
  return appDir
}

/** Today's busy events via EventKit. The first run shows the macOS Calendar permission prompt. */
async function todaysEvents(): Promise<CalEvent[]> {
  const appDir = await helperApp()
  const out = join(app.getPath('temp'), `yts-cal-${Date.now()}.json`)
  await run('open', ['-W', '-n', '-g', appDir, '--args', out], { timeout: 120_000 })
  if (!existsSync(out)) throw new Error('The calendar helper did not answer.')
  const data = JSON.parse(readFileSync(out, 'utf8')) as { events?: { start: string; end: string }[]; error?: string }
  rmSync(out, { force: true })
  if (data.error) throw new Error('denied')
  return (data.events ?? []).map((e) => ({ start: new Date(e.start), end: new Date(e.end) }))
}

/** First free hour today, from the preferred recording time onward (or from now if that's passed). */
export function findFreeHour(events: CalEvent[], from: Date, dayEnd: Date): Date | null {
  const busy = [...events].sort((a, b) => a.start.getTime() - b.start.getTime())
  let cursor = new Date(Math.ceil(from.getTime() / (15 * 60_000)) * 15 * 60_000)
  while (cursor.getTime() + 60 * 60_000 <= dayEnd.getTime()) {
    const end = new Date(cursor.getTime() + 60 * 60_000)
    const clash = busy.find((e) => e.start < end && e.end > cursor)
    if (!clash) return cursor
    cursor = new Date(Math.max(clash.end.getTime(), cursor.getTime() + 15 * 60_000))
  }
  return null
}

/** What to record next: the soonest planned video that isn't recorded yet, else the oldest idea. */
function nextToRecord(videos: Video[]): Video | null {
  const todo = videos.filter((v) => !v.youtubeId && (v.stage === 'idea' || v.stage === 'scripted'))
  const planned = todo.filter((v) => v.scheduledAt).sort((a, b) => a.scheduledAt!.localeCompare(b.scheduledAt!))
  return planned[0] ?? todo.filter((v) => v.stage === 'scripted')[0] ?? todo.sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0] ?? null
}

export async function recordingSlot(): Promise<RecordingSlot | null> {
  const s = db.getSettings()
  const videos = db.listVideos()
  const video = nextToRecord(videos)
  const now = new Date()
  const [h, m] = s.recordingTime.split(':').map(Number)
  const preferred = new Date(now)
  preferred.setHours(h || 16, m || 0, 0, 0)
  const dayEnd = new Date(now)
  dayEnd.setHours(21, 0, 0, 0)
  const from = preferred > now ? preferred : now

  let at: Date | null = from
  let source: RecordingSlot['source'] = 'preferred'
  let calendarError: string | null = null
  if (s.useCalendar) {
    try {
      at = findFreeHour(await todaysEvents(), from, dayEnd)
      source = 'calendar'
    } catch (err) {
      calendarError =
        (err as Error).message === 'denied'
          ? 'Calendar access is off. Turn on “YouTube Secretary Calendar” in System Settings › Privacy & Security › Calendars.'
          : (err as Error).message
    }
  }
  if (!at || at >= dayEnd) return { at: null, video, source, calendarError, urgency: urgency(videos) }
  return { at: at.toISOString(), video, source, calendarError, urgency: urgency(videos) }
}

/** Escalates with how long it's been since the last public upload and how stale finished work is. */
export function urgency(videos: Video[]): RecordingSlot['urgency'] {
  const last = videos
    .filter((v) => v.youtubeId && v.privacy === 'public' && v.publishedAt)
    .map((v) => new Date(v.publishedAt!).getTime())
    .sort((a, b) => b - a)[0]
  const days = last ? Math.floor((Date.now() - last) / 86_400_000) : 999
  const stale = videos.filter((v) => !v.youtubeId && (v.stage === 'recorded' || v.stage === 'editing') && Date.now() - new Date(v.updatedAt).getTime() > 3 * 86_400_000)
  const level = days > 21 ? 3 : days > 10 ? 2 : days > 4 ? 1 : 0
  const message =
    level === 3
      ? `It's been ${days} days since your last upload. One short video today gets you going again.`
      : level === 2
        ? `${days} days since your last upload. Keep it small: one Short or one tip.`
        : level === 1
          ? `Last upload was ${days} days ago. A good day to record.`
          : 'You’re on track.'
  return { level, daysSinceUpload: days, staleTitles: stale.map((v) => v.title), message }
}
