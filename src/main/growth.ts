import { youtube } from '@googleapis/youtube'
import { z } from 'zod'
import * as db from './db'
import { getAuth } from './google'
import { parseIsoDuration } from './youtube'
import { structured } from './ai'
import { channelSystemPrompt, saveDraft, latestDraft } from './metadata'
import { changed, runJob } from './events'
import type { Competitor, CompetitorVideo, KeywordReport } from '@shared/types'

const yt = () => youtube({ version: 'v3', auth: getAuth() })

// Competitor watch ------------------------------------------------------------------------

type Row = { id: string; title: string; handle: string; thumbnail_url: string | null; subscribers: number; videos: string; synced_at: string | null }
const toCompetitor = (r: Row): Competitor => {
  const videos = JSON.parse(r.videos) as CompetitorVideo[]
  return { id: r.id, title: r.title, handle: r.handle, thumbnailUrl: r.thumbnail_url, subscribers: r.subscribers, videos, syncedAt: r.synced_at }
}

export function listCompetitors(): Competitor[] {
  return (db.getDb().prepare('SELECT * FROM competitors ORDER BY title').all() as Row[]).map(toCompetitor)
}

/** Accepts @handle, a channel URL, or a channel ID. */
export async function addCompetitor(input: string): Promise<Competitor[]> {
  const raw = input.trim()
  const handle = /@([\w.-]+)/.exec(raw)?.[1]
  const id = /(UC[\w-]{22})/.exec(raw)?.[1]
  if (!handle && !id) throw new Error('Paste a channel handle like @someone or a channel link.')
  const res = await yt().channels.list({ part: ['snippet', 'statistics'], ...(id ? { id: [id] } : { forHandle: handle }) })
  const c = res.data.items?.[0]
  if (!c?.id) throw new Error('Could not find that channel.')
  db.getDb()
    .prepare('INSERT OR IGNORE INTO competitors (id, title, handle, thumbnail_url, subscribers) VALUES (?, ?, ?, ?, ?)')
    .run(c.id, c.snippet?.title ?? '', c.snippet?.customUrl ?? handle ?? '', c.snippet?.thumbnails?.default?.url ?? null, Number(c.statistics?.subscriberCount ?? 0))
  await syncCompetitor(c.id)
  return listCompetitors()
}

export function removeCompetitor(id: string): Competitor[] {
  db.getDb().prepare('DELETE FROM competitors WHERE id = ?').run(id)
  changed('settings')
  return listCompetitors()
}

/** Latest 25 uploads with views. Outlier = views relative to that channel's median. */
export async function syncCompetitor(id: string): Promise<void> {
  const ch = await yt().channels.list({ part: ['contentDetails', 'statistics', 'snippet'], id: [id] })
  const uploads = ch.data.items?.[0]?.contentDetails?.relatedPlaylists?.uploads
  if (!uploads) return
  const items = await yt().playlistItems.list({ part: ['contentDetails'], playlistId: uploads, maxResults: 25 })
  const ids = (items.data.items ?? []).map((i) => i.contentDetails?.videoId).filter((x): x is string => !!x)
  const vids = ids.length ? await yt().videos.list({ part: ['snippet', 'statistics', 'contentDetails'], id: ids, maxResults: 25 }) : null
  const list = (vids?.data.items ?? []).map((v) => ({
    id: v.id!,
    title: v.snippet?.title ?? '',
    views: Number(v.statistics?.viewCount ?? 0),
    publishedAt: v.snippet?.publishedAt ?? '',
    durationS: parseIsoDuration(v.contentDetails?.duration),
    thumbnailUrl: v.snippet?.thumbnails?.medium?.url ?? null,
    outlier: 0
  }))
  const sorted = [...list].map((v) => v.views).sort((a, b) => a - b)
  const median = sorted[Math.floor(sorted.length / 2)] || 1
  for (const v of list) v.outlier = Math.round((v.views / median) * 10) / 10
  db.getDb()
    .prepare('UPDATE competitors SET videos = ?, synced_at = ?, subscribers = ? WHERE id = ?')
    .run(JSON.stringify(list), db.now(), Number(ch.data.items?.[0]?.statistics?.subscriberCount ?? 0), id)
  changed('settings')
}

export async function syncAllCompetitors(): Promise<void> {
  const all = listCompetitors()
  await runJob('Checking competitors', async (report) => {
    for (const [i, c] of all.entries()) {
      report(i / all.length, c.title)
      await syncCompetitor(c.id)
    }
  })
}

const GapSchema = z.object({
  summary: z.string().describe('2-3 sentences on what is working for these channels right now'),
  ideas: z.array(z.object({ title: z.string(), kind: z.enum(['long', 'short']), why: z.string() })).describe('5 to 7 ideas for topics they are winning with that I have not covered, in my style')
})
export type CompetitorGaps = z.infer<typeof GapSchema>

export async function competitorGaps(): Promise<CompetitorGaps> {
  const comps = listCompetitors()
  if (!comps.length) throw new Error('Add a few channels first.')
  const mine = db
    .listVideos()
    .filter((v) => v.youtubeId)
    .map((v) => v.title)
    .slice(0, 150)
  const theirs = comps
    .map((c) => `${c.title}:\n${c.videos.slice(0, 25).map((v) => `- ${v.title} (${v.views} views, ${v.outlier}x their median)`).join('\n')}`)
    .join('\n\n')
  const res = await structured({
    system: channelSystemPrompt(),
    prompt: `Here are recent uploads from channels like mine. Outliers (well above that channel's median) show what the audience wants right now.\n\n${theirs}\n\nMy titles so far:\n${mine.join('\n')}\n\nWhat are they winning with that I haven't covered? Suggest ideas I'd genuinely make.`,
    schema: GapSchema,
    effort: 'medium'
  })
  db.setKv('competitorGaps', res)
  return res
}

export function cachedGaps(): CompetitorGaps | null {
  return db.getKv<CompetitorGaps>('competitorGaps')
}

// Keyword ideas ------------------------------------------------------------------------------

/** YouTube's public search autocomplete. It shows what people type, not how many: there is no volume. */
async function suggest(q: string): Promise<string[]> {
  const url = `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&hl=en&q=${encodeURIComponent(q)}`
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) })
  if (!res.ok) return []
  const data = (await res.json()) as [string, string[]]
  return data[1] ?? []
}

const KeywordSchema = z.object({
  keywords: z
    .array(z.object({ keyword: z.string(), intent: z.string().describe('what the searcher wants'), fit: z.enum(['great', 'good', 'stretch']), titleIdea: z.string() }))
    .describe('the 8 to 12 best search phrases for my channel, best first'),
  tags: z.array(z.string()).describe('10 to 15 tags'),
  advice: z.string().describe('2 sentences: which phrase to target and how to use it in the title, description and first line spoken')
})

export async function keywordIdeas(seed: string, videoId?: string): Promise<KeywordReport> {
  const s = seed.trim()
  if (!s) throw new Error('Type a topic first.')
  const queries = [s, `how to ${s}`, `${s} tutorial`, `${s} vs`, `${s} for beginners`, `${s} 2026`, `best ${s}`]
  const results = await Promise.all(queries.map((q) => suggest(q).catch(() => [])))
  const counts = new Map<string, number>()
  results.flat().forEach((k, i) => counts.set(k, (counts.get(k) ?? 0) + 10 - (i % 10)))
  const suggestions = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k).slice(0, 60)
  if (!suggestions.length) throw new Error('YouTube returned no suggestions for that topic. Try a broader phrase.')
  const res = await structured({
    system: channelSystemPrompt(),
    prompt: `Topic: ${s}\nYouTube autocomplete suggestions (what people actually type, roughly most common first):\n${suggestions.join('\n')}\n\nPick the phrases that fit my channel and that I can rank for as a small channel (specific beats broad).`,
    schema: KeywordSchema,
    effort: 'low',
    maxTokens: 6000
  })
  const report: KeywordReport = { seed: s, suggestions, ...res, createdAt: db.now() }
  if (videoId) saveDraft(videoId, 'keywords', report)
  db.setKv('lastKeywords', report)
  return report
}

export function lastKeywords(videoId?: string): KeywordReport | null {
  return videoId ? latestDraft<KeywordReport>(videoId, 'keywords') : db.getKv<KeywordReport>('lastKeywords')
}
