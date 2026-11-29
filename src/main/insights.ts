import { youtubeAnalytics } from '@googleapis/youtubeanalytics'
import { z } from 'zod'
import * as db from './db'
import * as yt from './youtube'
import { getAuth } from './google'
import { structured } from './ai'
import { channelSystemPrompt, ensureTranscript, fmtTime, saveDraft, latestDraft } from './metadata'
import { listThumbnails } from './thumbs'
import { changed } from './events'
import type { AbTest, AbVariantResult, RetentionReport } from '@shared/types'

const ymd = (d: Date): string => d.toISOString().slice(0, 10)

// Retention ------------------------------------------------------------------------------------

const InsightSchema = z.object({
  summary: z.string().describe('2 sentences on how this video holds attention compared with similar videos'),
  drops: z.array(z.object({ time: z.string(), why: z.string(), fix: z.string() })).describe('the biggest drop-offs: likely reason from what I was saying, and what to do differently next time'),
  keep: z.array(z.string()).describe('1-3 moments that held well and why')
})

export async function retention(videoId: string): Promise<RetentionReport> {
  const v = db.getVideo(videoId)
  if (!v?.youtubeId || !v.publishedAt) throw new Error('Retention is only available for published videos.')
  const api = youtubeAnalytics({ version: 'v2', auth: getAuth() })
  const res = await api.reports.query({
    ids: 'channel==MINE',
    startDate: ymd(new Date(v.publishedAt)),
    endDate: ymd(new Date(Date.now() - 86_400_000)),
    metrics: 'audienceWatchRatio,relativeRetentionPerformance',
    dimensions: 'elapsedVideoTimeRatio',
    filters: `video==${v.youtubeId}`
  })
  const rows = (res.data.rows ?? []) as number[][]
  if (rows.length < 10) throw new Error('YouTube does not have enough views on this video for a retention curve yet.')
  const dur = v.durationS ?? 0
  const curve = rows.map((r) => ({ ratio: r[0], watch: r[1], relative: r[2] }))
  // Biggest drops between neighbouring points (ignore the first 2% where everyone skims).
  const drops = curve
    .slice(1)
    .map((p, i) => ({ at: p.ratio, drop: curve[i].watch - p.watch }))
    .filter((d) => d.at > 0.03)
    .sort((a, b) => b.drop - a.drop)
    .slice(0, 4)
    .sort((a, b) => a.at - b.at)
  const segs = await ensureTranscript(v)
  const near = (sec: number): string =>
    segs
      ?.filter((s) => s.end >= sec - 12 && s.start <= sec + 6)
      .map((s) => s.text)
      .join(' ') ?? ''
  const ai = await structured({
    system: channelSystemPrompt(),
    prompt: `Explain the audience retention of my video "${v.title}" (${fmtTime(dur)}).
Retention curve (share of viewers still watching at each point; relative 0.5 = average for similar videos):
${curve.filter((_, i) => i % 5 === 0).map((p) => `${fmtTime(p.ratio * dur)}: ${Math.round(p.watch * 100)}% (relative ${p.relative.toFixed(2)})`).join('\n')}
Biggest drops and what I was saying there:
${drops.map((d) => `${fmtTime(d.at * dur)} (-${Math.round(d.drop * 100)} points): "${near(d.at * dur)}"`).join('\n')}`,
    schema: InsightSchema,
    effort: 'medium'
  })
  const report: RetentionReport = { curve, durationS: dur, ...ai, createdAt: db.now() }
  saveDraft(videoId, 'retention', report)
  return report
}

export function cachedRetention(videoId: string): RetentionReport | null {
  return latestDraft<RetentionReport>(videoId, 'retention')
}

// A/B tests ---------------------------------------------------------------------------------------
// YouTube's own Test & Compare isn't in the API, so tests rotate variants every few days and compare
// average daily views per variant. The API has no impressions/CTR, so views per day is the signal.

type TestRow = { id: string; video_id: string; kind: string; variants: string; current: number; rotate_days: number; status: string; periods: string; started_at: string; rotated_at: string; winner: number | null }
const toTest = (r: TestRow): AbTest => ({
  id: r.id,
  videoId: r.video_id,
  kind: r.kind as AbTest['kind'],
  variants: JSON.parse(r.variants),
  current: r.current,
  rotateDays: r.rotate_days,
  status: r.status as AbTest['status'],
  periods: JSON.parse(r.periods),
  startedAt: r.started_at,
  rotatedAt: r.rotated_at,
  winner: r.winner
})

export function listTests(): AbTest[] {
  return (db.getDb().prepare('SELECT * FROM ab_tests ORDER BY started_at DESC').all() as TestRow[]).map(toTest)
}

function getTest(id: string): AbTest {
  const r = db.getDb().prepare('SELECT * FROM ab_tests WHERE id = ?').get(id) as TestRow | undefined
  if (!r) throw new Error('Test not found')
  return toTest(r)
}

async function applyVariant(test: Pick<AbTest, 'videoId' | 'kind' | 'variants'>, index: number): Promise<void> {
  const v = db.getVideo(test.videoId)!
  const value = test.variants[index]
  if (test.kind === 'title') {
    await yt.updateMetadata(v.youtubeId!, { title: value, description: v.description, tags: v.tags })
    db.updateVideo(v.id, { title: value })
  } else {
    const t = listThumbnails(v.id).find((x) => x.id === value)
    if (!t) throw new Error('A thumbnail in this test was removed.')
    await yt.setThumbnail(v.youtubeId!, t.filePath)
  }
}

export async function startTest(videoId: string, kind: AbTest['kind'], variants: string[], rotateDays: number): Promise<AbTest> {
  const v = db.getVideo(videoId)
  if (!v?.youtubeId || v.privacy !== 'public') throw new Error('Tests only make sense on public videos.')
  const clean = [...new Set(variants.map((x) => x.trim()).filter(Boolean))]
  if (clean.length < 2) throw new Error('Add at least two different variants.')
  if (kind === 'title' && clean.some((t) => t.length > 100)) throw new Error('Titles must be 100 characters or less.')
  if (listTests().some((t) => t.videoId === videoId && t.status === 'running')) throw new Error('This video already has a running test.')
  const id = db.uid()
  const now = db.now()
  await applyVariant({ videoId, kind, variants: clean }, 0)
  db.getDb()
    .prepare('INSERT INTO ab_tests (id, video_id, kind, variants, current, rotate_days, periods, started_at, rotated_at) VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?)')
    .run(id, videoId, kind, JSON.stringify(clean), Math.max(1, rotateDays), JSON.stringify([{ variant: 0, start: now, end: null }]), now, now)
  db.logActivity(`Started a ${kind} test`, videoId, { title: v.title }, { variants: clean }, false)
  changed('videos')
  changed('activity')
  return getTest(id)
}

/** Called by the background tick: moves running tests to their next variant when a period is up. */
export async function rotateTests(): Promise<number> {
  let rotated = 0
  for (const t of listTests().filter((x) => x.status === 'running')) {
    if (Date.now() - new Date(t.rotatedAt).getTime() < t.rotateDays * 86_400_000) continue
    const next = (t.current + 1) % t.variants.length
    const now = db.now()
    const periods = t.periods.map((p) => (p.end ? p : { ...p, end: now }))
    periods.push({ variant: next, start: now, end: null })
    try {
      await applyVariant(t, next)
    } catch {
      continue
    }
    // Each variant gets two periods, then the test stops and waits for you to pick.
    const done = periods.filter((p) => p.end).length >= t.variants.length * 2
    db.getDb()
      .prepare('UPDATE ab_tests SET current = ?, periods = ?, rotated_at = ?, status = ? WHERE id = ?')
      .run(next, JSON.stringify(periods), now, done ? 'review' : 'running', t.id)
    db.logActivity(`Rotated ${t.kind} test to variant ${next + 1}`, t.videoId, null, { variant: t.variants[next] }, true)
    rotated++
  }
  if (rotated) changed('activity')
  return rotated
}

/** Average daily views per variant, from YouTube Analytics daily views for the video. */
export async function testResults(id: string): Promise<AbVariantResult[]> {
  const t = getTest(id)
  const v = db.getVideo(t.videoId)!
  const end = new Date(Date.now() - 2 * 86_400_000)
  const api = youtubeAnalytics({ version: 'v2', auth: getAuth() })
  const res = await api.reports.query({
    ids: 'channel==MINE',
    startDate: ymd(new Date(t.startedAt)),
    endDate: ymd(end < new Date(t.startedAt) ? new Date(t.startedAt) : end),
    metrics: 'views',
    dimensions: 'day',
    filters: `video==${v.youtubeId}`
  })
  const daily = new Map(((res.data.rows ?? []) as [string, number][]).map(([d, n]) => [d, n]))
  return t.variants.map((label, i) => {
    let views = 0
    let days = 0
    for (const p of t.periods.filter((x) => x.variant === i)) {
      const from = new Date(p.start)
      const to = p.end ? new Date(p.end) : new Date()
      for (let d = new Date(from); d < to && d <= end; d.setDate(d.getDate() + 1)) {
        const key = ymd(d)
        if (daily.has(key)) {
          views += daily.get(key)!
          days++
        }
      }
    }
    return { variant: i, label: t.kind === 'title' ? label : `Thumbnail ${i + 1}`, views, days, perDay: days ? Math.round((views / days) * 10) / 10 : 0 }
  })
}

export async function finishTest(id: string, winner: number): Promise<AbTest> {
  const t = getTest(id)
  if (winner < 0 || winner >= t.variants.length) throw new Error('Pick a variant.')
  await applyVariant(t, winner)
  const now = db.now()
  const periods = t.periods.map((p) => (p.end ? p : { ...p, end: now }))
  db.getDb().prepare("UPDATE ab_tests SET status = 'done', winner = ?, current = ?, periods = ? WHERE id = ?").run(winner, winner, JSON.stringify(periods), id)
  db.logActivity(`Finished a ${t.kind} test`, t.videoId, null, { winner: t.variants[winner] }, false)
  changed('videos')
  changed('activity')
  return getTest(id)
}
