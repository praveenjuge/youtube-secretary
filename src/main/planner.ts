import { z } from 'zod'
import * as db from './db'
import { structured } from './ai'
import { channelSystemPrompt } from './metadata'
import { changed } from './events'
import type { TodayBrief, Video, WeekProgress } from '@shared/types'

/** Monday 00:00 local time of the week containing `d`. */
export function weekStart(d = new Date()): Date {
  const s = new Date(d)
  s.setHours(0, 0, 0, 0)
  s.setDate(s.getDate() - ((s.getDay() + 6) % 7))
  return s
}

const dateKey = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** When a video goes out (or went out). */
export const releaseDate = (v: Video): Date | null => {
  const iso = v.publishedAt ?? v.scheduledAt
  return iso ? new Date(iso) : null
}

const countsFor = (videos: Video[], from: Date, to: Date): { long: number; shorts: number } => {
  let long = 0
  let shorts = 0
  for (const v of videos) {
    if (v.stage !== 'published' && v.stage !== 'scheduled') continue
    if (v.youtubeId && v.privacy !== 'public' && v.stage === 'published') continue
    const d = releaseDate(v)
    if (!d || d < from || d >= to) continue
    if (v.kind === 'short') shorts++
    else long++
  }
  return { long, shorts }
}

export function weekProgress(videos = db.listVideos()): WeekProgress {
  const s = db.getSettings()
  const start = weekStart()
  const end = new Date(start)
  end.setDate(end.getDate() + 7)
  const { long, shorts } = countsFor(videos, start, end)
  // Streak: consecutive weeks (counting back from last week, plus this week if it already has one) with at least one upload.
  let streak = long + shorts > 0 ? 1 : 0
  const cursor = new Date(start)
  for (let i = 0; i < 520; i++) {
    const to = new Date(cursor)
    cursor.setDate(cursor.getDate() - 7)
    const c = countsFor(videos, cursor, to)
    if (c.long + c.shorts === 0) break
    streak++
  }
  return { weekStart: start.toISOString(), long, shorts, goalLong: s.weeklyGoalLong, goalShorts: s.weeklyGoalShorts, streakWeeks: streak }
}

function gaps(videos: Video[], p: WeekProgress): string[] {
  const out: string[] = []
  const missingLong = p.goalLong - p.long
  const missingShorts = p.goalShorts - p.shorts
  const daysLeft = 7 - ((new Date().getDay() + 6) % 7)
  if (missingLong > 0) out.push(`${missingLong} more long video${missingLong > 1 ? 's' : ''} to hit this week's goal (${daysLeft} day${daysLeft > 1 ? 's' : ''} left)`)
  if (missingShorts > 0) out.push(`${missingShorts} more Short${missingShorts > 1 ? 's' : ''} this week`)
  const ready = videos.filter((v) => v.stage === 'ready' && !v.scheduledAt).length
  if (ready) out.push(`${ready} video${ready > 1 ? 's are' : ' is'} ready but not scheduled`)
  // Days in the next 7 with nothing going out
  const next = new Set(
    videos
      .filter((v) => v.stage === 'scheduled' || (v.scheduledAt && !v.youtubeId))
      .map((v) => releaseDate(v))
      .filter((d): d is Date => !!d)
      .map(dateKey)
  )
  const empty: string[] = []
  for (let i = 1; i <= 7; i++) {
    const d = new Date()
    d.setDate(d.getDate() + i)
    if (!next.has(dateKey(d))) empty.push(d.toLocaleDateString(undefined, { weekday: 'short' }))
  }
  if (empty.length === 7) out.push('Nothing is scheduled for the next 7 days')
  return out
}

export function todayBrief(): TodayBrief {
  const videos = db.listVideos()
  const p = weekProgress(videos)
  const local = videos.filter((v) => !v.youtubeId)
  const byStage = (...stages: Video['stage'][]): Video[] => local.filter((v) => stages.includes(v.stage))
  const now = new Date()
  const in14 = new Date(now.getTime() + 14 * 86_400_000)
  const comments = db.getDb().prepare("SELECT COUNT(*) n, SUM(is_question) q FROM comments WHERE status = 'open'").get() as { n: number; q: number | null }
  return {
    progress: p,
    toRecord: byStage('idea', 'scripted').slice(0, 8),
    toEdit: byStage('recorded', 'editing'),
    toPublish: byStage('ready'),
    upcoming: videos
      .filter((v) => {
        const d = v.scheduledAt ? new Date(v.scheduledAt) : null
        return d && d >= now && d <= in14 && v.stage !== 'published'
      })
      .sort((a, b) => a.scheduledAt!.localeCompare(b.scheduledAt!)),
    openComments: comments.n ?? 0,
    openQuestions: comments.q ?? 0,
    focus: db.getKv<string>(`focus:${dateKey(now)}`),
    gaps: gaps(videos, p)
  }
}

// AI: daily focus + idea suggestions ---------------------------------------------------------

export async function generateFocus(): Promise<string> {
  const b = todayBrief()
  const lastUpload = db
    .listVideos()
    .filter((v) => v.youtubeId && v.privacy === 'public' && v.publishedAt)
    .sort((a, b) => b.publishedAt!.localeCompare(a.publishedAt!))[0]
  const list = (vs: Video[]): string => vs.map((v) => `${v.title} (${v.kind})`).join('; ') || 'none'
  const res = await structured({
    system: channelSystemPrompt(),
    prompt: `You're my YouTube secretary. Today is ${new Date().toDateString()}.
Last public upload: ${lastUpload ? `${lastUpload.title} on ${lastUpload.publishedAt!.slice(0, 10)}` : 'unknown'}.
This week: ${b.progress.long}/${b.progress.goalLong} long, ${b.progress.shorts}/${b.progress.goalShorts} Shorts.
Ideas to record: ${list(b.toRecord)}
Recorded, needs editing: ${list(b.toEdit)}
Ready to publish: ${list(b.toPublish)}
Scheduled soon: ${list(b.upcoming)}
Open comments: ${b.openComments} (${b.openQuestions} questions)
Gaps: ${b.gaps.join('; ') || 'none'}

Tell me the one or two things to do today, in a friendly, direct way. Max 2 short sentences.`,
    schema: z.object({ focus: z.string() }),
    effort: 'low',
    maxTokens: 4000
  })
  db.setKv(`focus:${dateKey(new Date())}`, res.focus)
  return res.focus
}

const IdeasSchema = z.object({
  ideas: z
    .array(z.object({ title: z.string(), kind: z.enum(['long', 'short']), why: z.string() }))
    .describe('6 to 8 concrete video ideas: mostly long-form, a couple of Shorts')
})

export async function suggestIdeas(): Promise<{ title: string; kind: 'long' | 'short'; why: string }[]> {
  const vids = db.listVideos().filter((v) => v.youtubeId && v.privacy === 'public')
  const top = [...vids].sort((a, b) => b.views - a.views).slice(0, 15)
  const recent = [...vids].sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? '')).slice(0, 20)
  const planned = db.listVideos().filter((v) => !v.youtubeId).map((v) => v.title)
  const res = await structured({
    system: channelSystemPrompt(),
    prompt: `Suggest new video ideas for my channel.
Top performers: ${top.map((v) => `${v.title} (${v.views} views)`).join('; ')}
Most recent: ${recent.map((v) => v.title).join('; ')}
Already planned (don't repeat): ${planned.join('; ') || 'none'}
Lean on what performed well (Figma + shadcn/ui workflows, design systems, my own tools) and give each a working title in my style plus one line on why.`,
    schema: IdeasSchema,
    effort: 'medium'
  })
  return res.ideas
}

export function addIdea(title: string, kind: 'long' | 'short', notes = ''): Video {
  const v = db.createVideo({ title, kind, stage: 'idea', notes })
  changed('videos')
  return v
}
