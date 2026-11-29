import { z } from 'zod'
import * as db from './db'
import * as yt from './youtube'
import { structured } from './ai'
import { fetchCaptions } from './captions'
import { cachedChannel } from './channel'
import { auditVideo } from './audit'
import { changed } from './events'
import type { LinkItem, MetadataDraft, MetadataVersion, TranscriptSegment, Video } from '@shared/types'

// Link library -------------------------------------------------------------------

type LinkRow = { id: string; label: string; url: string; kind: string; in_footer: number }
const toLink = (r: LinkRow): LinkItem => ({ id: r.id, label: r.label, url: r.url, kind: r.kind as LinkItem['kind'], inFooter: !!r.in_footer })

export function listLinks(): LinkItem[] {
  return (db.getDb().prepare('SELECT * FROM links ORDER BY sort, label').all() as LinkRow[]).map(toLink)
}

export function saveLink(l: Omit<LinkItem, 'id'> & { id?: string }): LinkItem[] {
  if (!/^https?:\/\//.test(l.url)) throw new Error('Links must start with http:// or https://')
  const id = l.id ?? db.uid()
  db.getDb()
    .prepare(
      `INSERT INTO links (id, label, url, kind, in_footer) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET label = excluded.label, url = excluded.url, kind = excluded.kind, in_footer = excluded.in_footer`
    )
    .run(id, l.label.trim(), l.url.trim(), l.kind, l.inFooter ? 1 : 0)
  changed('settings')
  return listLinks()
}

export function deleteLink(id: string): LinkItem[] {
  db.getDb().prepare('DELETE FROM links WHERE id = ?').run(id)
  changed('settings')
  return listLinks()
}

function labelFromUrl(url: string): string {
  const u = new URL(url)
  const last = u.pathname.split('/').filter(Boolean).pop() ?? ''
  const name = (last && !/^\d+$/.test(last) ? last : u.hostname.replace(/^www\./, '')).replace(/[-_]/g, ' ')
  return name.charAt(0).toUpperCase() + name.slice(1, 40)
}

/** Seeds the library from "Label: https://..." lines that repeat across the channel's descriptions. */
export function seedLinksFromChannel(): void {
  if (listLinks().length) return
  const counts = new Map<string, { label: string; n: number }>()
  for (const v of db.listVideos()) {
    for (const m of v.description.matchAll(/^([A-Za-z][\w ()]{1,30}):\s*(https?:\/\/\S+)\s*$/gm)) {
      const url = m[2].replace(/\/$/, '')
      const cur = counts.get(url)
      const generic = /^(link|get it here|download|here|try it|check it out)$/i.test(m[1].trim())
      counts.set(url, { label: cur?.label ?? (generic ? labelFromUrl(url) : m[1].trim()), n: (cur?.n ?? 0) + 1 })
    }
  }
  const social = /x\.com|twitter|dribbble|github|linkedin|instagram|praveenjuge\.com$/i
  ;[...counts.entries()]
    .filter(([, c]) => c.n >= 3)
    .sort((a, b) => b[1].n - a[1].n)
    .slice(0, 12)
    .forEach(([url, c], i) => {
      const isSocial = social.test(url)
      db.getDb()
        .prepare('INSERT INTO links (id, label, url, kind, in_footer, sort) VALUES (?, ?, ?, ?, ?, ?)')
        .run(db.uid(), c.label, url, isSocial ? 'social' : 'product', isSocial ? 1 : 0, i)
    })
}

export function footerText(): string {
  const custom = db.getSettings().footerTemplate.trim()
  if (custom) return custom
  return listLinks()
    .filter((l) => l.inFooter)
    .map((l) => `${l.label}: ${l.url}`)
    .join('\n')
}

// Voice profile ----------------------------------------------------------------------

const VoiceSchema = z.object({
  summary: z.string().describe('2-3 sentences on who the channel is for and how it sounds'),
  titlePatterns: z.array(z.string()).describe('Recurring title formats with an example each'),
  whatWorks: z.array(z.string()).describe('What the top performers have in common'),
  dos: z.array(z.string()),
  donts: z.array(z.string()),
  audience: z.string()
})
export type VoiceProfile = z.infer<typeof VoiceSchema>

export function getVoiceProfile(): VoiceProfile | null {
  return db.getKv<VoiceProfile>('voiceProfile')
}

export async function buildVoiceProfile(): Promise<VoiceProfile> {
  const vids = db.listVideos().filter((v) => v.youtubeId && v.privacy === 'public')
  if (vids.length < 5) throw new Error('Sync your channel first so there are titles to learn from.')
  const top = [...vids].sort((a, b) => b.views - a.views).slice(0, 25)
  const lines = vids.map((v) => `- ${v.title} (${v.views} views, ${v.kind}, ${v.publishedAt?.slice(0, 10)})`).join('\n')
  const samples = top
    .slice(0, 6)
    .map((v) => `### ${v.title}\n${v.description.slice(0, 600)}`)
    .join('\n\n')
  const profile = await structured({
    system: 'You analyse YouTube channels and describe their voice so an assistant can write new titles and descriptions that sound like the creator, only sharper.',
    prompt: `Channel: ${cachedChannel()?.title ?? ''}\n\nEvery title with views:\n${lines}\n\nTop performers: ${top
      .map((v) => v.title)
      .join(' | ')}\n\nSample descriptions:\n${samples}\n\nDescribe this channel's voice.`,
    schema: VoiceSchema,
    effort: 'high'
  })
  db.setKv('voiceProfile', profile)
  changed('settings')
  return profile
}

/** Stable system prompt for all writing tasks: cached across calls. */
export function channelSystemPrompt(): string {
  const ch = cachedChannel()
  const voice = getVoiceProfile()
  const links = listLinks()
  return [
    `You are the writing assistant for the YouTube channel "${ch?.title ?? 'my channel'}" (${ch?.handle ?? ''}).`,
    'Write like the creator: casual, first person, plain words, no hype, no clickbait that the video does not deliver. Never use em dashes.',
    voice
      ? `Voice profile:\n${voice.summary}\nAudience: ${voice.audience}\nTitle patterns:\n- ${voice.titlePatterns.join('\n- ')}\nWhat works:\n- ${voice.whatWorks.join('\n- ')}\nDo:\n- ${voice.dos.join('\n- ')}\nDon't:\n- ${voice.donts.join('\n- ')}`
      : '',
    links.length ? `Known links (use the exact URL when the video is about one of these):\n${links.map((l) => `- ${l.label}: ${l.url}`).join('\n')}` : ''
  ]
    .filter(Boolean)
    .join('\n\n')
}

// Transcripts ---------------------------------------------------------------------------

export const fmtTime = (s: number): string => {
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = Math.floor(s % 60)
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`
}

export function transcriptText(segs: TranscriptSegment[], maxChars = 60_000): string {
  const text = segs.map((s) => `[${fmtTime(s.start)}] ${s.text}`).join('\n')
  return text.length > maxChars ? text.slice(0, maxChars) : text
}

/** Local transcript if we have one, otherwise the YouTube caption track for published videos. */
export async function ensureTranscript(v: Video): Promise<TranscriptSegment[] | null> {
  if (v.transcript?.length) return v.transcript
  if (!v.youtubeId) return null
  try {
    const segs = await fetchCaptions(v.youtubeId)
    if (segs) db.updateVideo(v.id, { transcript: segs, transcriptStatus: 'done' })
    return segs
  } catch {
    return null
  }
}

// Drafting ----------------------------------------------------------------------------------

const DraftSchema = z.object({
  titles: z.array(z.object({ title: z.string(), reason: z.string() })).describe('6 to 8 title options, best first, each under 70 characters'),
  description: z
    .string()
    .describe('Description body only: a 1-2 sentence hook, then a short paragraph of what the video covers, then a "Get it here: <url>" line if a product/link applies. No chapters, no footer, no hashtags.'),
  chapters: z
    .array(z.object({ time: z.string().describe('m:ss or h:mm:ss'), label: z.string() }))
    .describe('Chapters from the transcript. First must be 0:00. 3 to 10 entries, at least 10 seconds apart. Empty if no transcript.'),
  tags: z.array(z.string()).describe('10 to 15 search tags'),
  hashtags: z.array(z.string()).describe('2 or 3 hashtags without spaces, starting with #')
})

export function saveDraft(videoId: string, kind: string, payload: unknown): void {
  db.getDb().prepare('INSERT INTO ai_drafts (id, video_id, kind, payload, created_at) VALUES (?, ?, ?, ?, ?)').run(db.uid(), videoId, kind, JSON.stringify(payload), db.now())
}

export function latestDraft<T>(videoId: string, kind: string): T | null {
  const r = db.getDb().prepare('SELECT payload FROM ai_drafts WHERE video_id = ? AND kind = ? ORDER BY created_at DESC LIMIT 1').get(videoId, kind) as
    | { payload: string }
    | undefined
  return r ? (JSON.parse(r.payload) as T) : null
}

export async function draftMetadata(videoId: string): Promise<MetadataDraft> {
  const v = db.getVideo(videoId)
  if (!v) throw new Error('Video not found')
  const segs = await ensureTranscript(v)
  if (!segs && !v.notes.trim() && !v.youtubeId) throw new Error('Add notes or a transcript first so Claude knows what the video is about.')
  const prompt = [
    `Write YouTube metadata for this ${v.kind === 'short' ? 'Short' : 'long-form video'}.`,
    v.durationS ? `Length: ${fmtTime(v.durationS)}` : '',
    v.title ? `Current/working title: ${v.title}` : '',
    v.description ? `Current description:\n${v.description.slice(0, 1500)}` : '',
    v.notes ? `Creator's notes:\n${v.notes}` : '',
    segs ? `Transcript with timestamps:\n${transcriptText(segs)}` : 'No transcript available: base it on the notes and current title, and leave chapters empty.',
    v.kind === 'short' ? 'Shorts need no chapters. Keep the description to 1-2 lines.' : ''
  ]
    .filter(Boolean)
    .join('\n\n')
  const draft = await structured({ system: channelSystemPrompt(), prompt, schema: DraftSchema, effort: 'medium' })
  if (draft.chapters.length && draft.chapters[0].time !== '0:00') draft.chapters.unshift({ time: '0:00', label: 'Intro' })
  saveDraft(videoId, 'metadata', draft)
  return draft
}

/** Final description: body, chapters, footer, hashtags. */
export function composeDescription(body: string, chapters: MetadataDraft['chapters'], hashtags: string[]): string {
  const parts = [body.trim()]
  if (chapters.length >= 3) parts.push(chapters.map((c) => `${c.time} ${c.label}`).join('\n'))
  const footer = footerText()
  if (footer) parts.push(footer)
  if (hashtags.length) parts.push(hashtags.join(' '))
  return parts.join('\n\n')
}

// Versions --------------------------------------------------------------------------------

type VersionRow = { id: string; video_id: string; title: string; description: string; tags: string; source: string; created_at: string; applied_at: string | null }
const toVersion = (r: VersionRow): MetadataVersion => ({
  id: r.id,
  videoId: r.video_id,
  title: r.title,
  description: r.description,
  tags: JSON.parse(r.tags),
  source: r.source as MetadataVersion['source'],
  createdAt: r.created_at,
  appliedAt: r.applied_at
})

export function listVersions(videoId: string): MetadataVersion[] {
  return (db.getDb().prepare('SELECT * FROM metadata_versions WHERE video_id = ? ORDER BY created_at DESC').all(videoId) as VersionRow[]).map(toVersion)
}

export function saveVersion(videoId: string, data: { title: string; description: string; tags: string[] }, source: MetadataVersion['source']): MetadataVersion {
  if (data.title.length > 100) throw new Error('YouTube titles must be 100 characters or less.')
  if (data.description.length > 5000) throw new Error('YouTube descriptions must be 5000 characters or less.')
  if (/[<>]/.test(data.title + data.description)) throw new Error('YouTube does not allow < or > in titles or descriptions.')
  const id = db.uid()
  db.getDb()
    .prepare('INSERT INTO metadata_versions (id, video_id, title, description, tags, source, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(id, videoId, data.title, data.description, JSON.stringify(data.tags), source, db.now())
  const v = db.getVideo(videoId)
  // Drafts not on YouTube yet: the saved version becomes the working metadata immediately.
  if (v && !v.youtubeId) {
    db.updateVideo(videoId, data)
    db.getDb().prepare('UPDATE metadata_versions SET applied_at = ? WHERE id = ?').run(db.now(), id)
  }
  changed('videos')
  return listVersions(videoId).find((x) => x.id === id)!
}

/** Pushes a saved version to YouTube (or to the local draft) and logs the before/after. */
export async function applyVersion(versionId: string, auto = false): Promise<Video> {
  const r = db.getDb().prepare('SELECT * FROM metadata_versions WHERE id = ?').get(versionId) as VersionRow | undefined
  if (!r) throw new Error('Version not found')
  const ver = toVersion(r)
  const v = db.getVideo(ver.videoId)!
  const before = { title: v.title, description: v.description, tags: v.tags }
  const after = { title: ver.title, description: ver.description, tags: ver.tags }
  if (v.youtubeId) await yt.updateMetadata(v.youtubeId, after)
  // YouTube reads are eventually consistent, so store what we wrote instead of re-reading.
  const updated = db.updateVideo(v.id, after)
  if (v.youtubeId) {
    const { issues, score } = auditVideo(updated)
    db.updateVideo(v.id, { audit: issues, auditScore: score })
  }
  db.getDb().prepare('UPDATE metadata_versions SET applied_at = ? WHERE id = ?').run(db.now(), versionId)
  db.logActivity(v.youtubeId ? 'Updated metadata on YouTube' : 'Updated draft metadata', v.id, before, after, auto)
  changed('videos')
  changed('activity')
  return db.getVideo(v.id)!
}
