import { z } from 'zod'
import * as db from './db'
import * as yt from './youtube'
import { structured } from './ai'
import { channelSystemPrompt } from './metadata'
import { weekStart, weekProgress } from './planner'
import { changed } from './events'
import type { AnalyticsSummary, WeeklyReport } from '@shared/types'

const ymd = (d: Date): string => d.toISOString().slice(0, 10)

function titleMap(): Map<string, string> {
  return new Map(db.listVideos().flatMap((v) => (v.youtubeId ? [[v.youtubeId, v.title] as [string, string]] : [])))
}

/** YouTube Analytics lags ~2 days, so ranges end 2 days ago. */
export async function analytics(days: number): Promise<AnalyticsSummary> {
  const end = new Date(Date.now() - 2 * 86_400_000)
  const start = new Date(end.getTime() - (days - 1) * 86_400_000)
  const summary = await yt.fetchAnalytics(ymd(start), ymd(end), titleMap())
  db.setKv(`analytics:${days}`, summary)
  return summary
}

export function cachedAnalytics(days: number): AnalyticsSummary | null {
  return db.getKv<AnalyticsSummary>(`analytics:${days}`)
}

type Row = { id: string; week_start: string; body: string; created_at: string }
const toReport = (r: Row): WeeklyReport => ({ id: r.id, weekStart: r.week_start, body: r.body, createdAt: r.created_at })

export function listReports(): WeeklyReport[] {
  return (db.getDb().prepare('SELECT * FROM reports ORDER BY week_start DESC LIMIT 52').all() as Row[]).map(toReport)
}

/** Monday report on the week that just ended, compared with the week before. */
export async function weeklyReport(force = false): Promise<WeeklyReport> {
  const thisWeek = weekStart()
  const key = ymd(thisWeek)
  const existing = db.getDb().prepare('SELECT * FROM reports WHERE week_start = ?').get(key) as Row | undefined
  if (existing && !force) return toReport(existing)

  const lastWeekEnd = new Date(thisWeek.getTime() - 86_400_000)
  const lastWeekStart = new Date(thisWeek.getTime() - 7 * 86_400_000)
  const prevStart = new Date(thisWeek.getTime() - 14 * 86_400_000)
  const prevEnd = new Date(thisWeek.getTime() - 8 * 86_400_000)
  const titles = titleMap()
  const [last, prev] = await Promise.all([
    yt.fetchAnalytics(ymd(lastWeekStart), ymd(lastWeekEnd), titles),
    yt.fetchAnalytics(ymd(prevStart), ymd(prevEnd), titles)
  ])
  const uploads = db
    .listVideos()
    .filter((v) => v.youtubeId && v.publishedAt && new Date(v.publishedAt) >= lastWeekStart && new Date(v.publishedAt) < thisWeek)
  const p = weekProgress()
  const res = await structured({
    system: channelSystemPrompt(),
    prompt: `Write my weekly YouTube report for the week of ${ymd(lastWeekStart)}. Note: analytics can lag 1-2 days, so the last days may be incomplete.
Last week: ${last.totals.views} views, ${Math.round(last.totals.minutesWatched)} minutes watched, ${last.totals.subscribersGained} subscribers gained.
Week before: ${prev.totals.views} views, ${Math.round(prev.totals.minutesWatched)} minutes, ${prev.totals.subscribersGained} subscribers.
Top videos last week: ${last.top
      .slice(0, 8)
      .map((t) => `${t.title}: ${t.views} views, avg ${Math.round(t.avgViewDurationS)}s viewed`)
      .join('; ')}
Uploads last week: ${uploads.map((u) => `${u.title} (${u.kind})`).join('; ') || 'none'}
Goal: ${p.goalLong} long + ${p.goalShorts} Shorts per week. Current streak: ${p.streakWeeks} weeks.

Format as short markdown: a one-line headline, "What happened" (3 bullets with numbers), "What worked", "Try this week" (3 concrete actions). Keep it under 200 words, plain and encouraging, no em dashes.`,
    schema: z.object({ markdown: z.string() }),
    effort: 'medium'
  })
  const id = existing?.id ?? db.uid()
  db.getDb()
    .prepare('INSERT INTO reports (id, week_start, body, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(week_start) DO UPDATE SET body = excluded.body, created_at = excluded.created_at')
    .run(id, key, res.markdown, db.now())
  changed('reports')
  return listReports().find((r) => r.weekStart === key)!
}
