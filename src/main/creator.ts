import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { z } from 'zod'
import * as db from './db'
import { structured } from './ai'
import { channelSystemPrompt, ensureTranscript, transcriptText, saveDraft, latestDraft, fmtTime, listLinks } from './metadata'
import { bin } from './media'
import { changed, runJob } from './events'
import type { Video } from '@shared/types'

const run = promisify(execFile)

// Scripts and outlines ---------------------------------------------------------------------

const ScriptSchema = z.object({
  hook: z.string().describe('The first 1-2 sentences I say on camera. Gets to the point in under 10 seconds.'),
  outline: z.array(z.object({ point: z.string(), detail: z.string().describe('what to show or say, one line') })).describe('5 to 9 beats in order'),
  script: z
    .string()
    .describe('For mode "script": the full spoken script in markdown with ## section headings and [SHOW: ...] cues. For mode "outline": empty string.'),
  cta: z.string().describe('Closing line: what to try next, which product link to mention if one fits')
})

export async function writeScript(videoId: string, mode: 'outline' | 'script'): Promise<Video> {
  const v = db.getVideo(videoId)
  if (!v) throw new Error('Video not found')
  const top = db
    .listVideos()
    .filter((x) => x.youtubeId && x.privacy === 'public')
    .sort((a, b) => b.views - a.views)
    .slice(0, 8)
    .map((x) => `${x.title} (${x.views} views)`)
  const res = await structured({
    system: channelSystemPrompt(),
    prompt: `Write a ${mode === 'script' ? 'full talking script' : 'talking-points outline'} for my next ${v.kind === 'short' ? 'YouTube Short (under 60 seconds, one idea, fast)' : 'long-form video (aim for 4 to 7 minutes, like my best ones)'}.
Mode: ${mode}
Working title: ${v.title}
${v.notes ? `My notes:\n${v.notes}` : ''}
My best performers for reference: ${top.join('; ')}
I record my screen (Figma, browser, code) while talking, so mark what to show. Keep it how I talk: casual, first person, plain, no hype.`,
    schema: ScriptSchema,
    effort: mode === 'script' ? 'high' : 'medium'
  })
  const md = [
    `**Hook:** ${res.hook}`,
    '',
    '## Outline',
    ...res.outline.map((o, i) => `${i + 1}. **${o.point}** ${o.detail}`),
    '',
    res.script ? `## Script\n\n${res.script.trim()}\n` : '',
    `**Close:** ${res.cta}`
  ]
    .filter((l) => l !== null)
    .join('\n')
  const updated = db.updateVideo(videoId, { script: md.trim(), stage: v.stage === 'idea' ? 'scripted' : v.stage })
  changed('videos')
  return updated
}

// Recording day -------------------------------------------------------------------------------

/**
 * Plans a batch: outlines every chosen idea, then spreads their publish dates over the following
 * week (long videos Mon/Wed/Fri, Shorts Tue/Thu/Sat, at 17:30 local).
 */
export async function planRecordingDay(ids: string[], recordOn: string): Promise<{ planned: { id: string; title: string; publishAt: string }[] }> {
  const videos = ids.map((id) => db.getVideo(id)).filter((v): v is Video => !!v && !v.youtubeId)
  if (!videos.length) throw new Error('Pick at least one idea.')
  const day = new Date(recordOn)
  if (Number.isNaN(day.getTime())) throw new Error('Pick a recording date.')
  await runJob(`Planning a recording day for ${videos.length} videos`, async (report) => {
    let done = 0
    const queue = [...videos]
    const worker = async (): Promise<void> => {
      for (let v = queue.shift(); v; v = queue.shift()) {
        if (!v.script.trim()) await writeScript(v.id, 'outline')
        report(++done / videos.length, v.title)
      }
    }
    await Promise.all([worker(), worker(), worker()])
  })
  // Publish slots start the day after recording.
  const slots = (kind: 'long' | 'short'): Date[] => {
    const days = kind === 'long' ? [1, 3, 5] : [2, 4, 6]
    const out: Date[] = []
    for (let i = 1; out.length < 12; i++) {
      const d = new Date(day)
      d.setDate(d.getDate() + i)
      if (days.includes(d.getDay())) {
        d.setHours(17, 30, 0, 0)
        out.push(d)
      }
    }
    return out
  }
  const free = { long: slots('long'), short: slots('short') }
  const planned = videos.map((v) => {
    const at = free[v.kind].shift()!
    db.updateVideo(v.id, { scheduledAt: at.toISOString(), stage: 'scripted' })
    return { id: v.id, title: v.title, publishAt: at.toISOString() }
  })
  db.setKv('recordingDay', { date: day.toISOString(), ids: videos.map((v) => v.id) })
  db.logActivity(`Planned a recording day for ${day.toDateString()}`, null, null, planned, false)
  changed('videos')
  changed('activity')
  return { planned }
}

export function recordingDay(): { date: string; ids: string[] } | null {
  const r = db.getKv<{ date: string; ids: string[] }>('recordingDay')
  if (!r) return null
  const d = new Date(r.date)
  d.setHours(23, 59)
  return d >= new Date() ? r : null
}

// Cross-posting -----------------------------------------------------------------------------------

const CrossSchema = z.object({
  posts: z
    .array(z.object({ platform: z.enum(['X', 'LinkedIn', 'Instagram', 'TikTok']), text: z.string(), hashtags: z.array(z.string()) }))
    .describe('One post per platform, each written for how that platform reads: X short and punchy, LinkedIn a few lines with a takeaway, Instagram and TikTok casual with a hook first line')
})
export type CrossPost = z.infer<typeof CrossSchema>['posts'][number]

export async function crossPost(videoId: string): Promise<CrossPost[]> {
  const v = db.getVideo(videoId)
  if (!v) throw new Error('Video not found')
  const segs = await ensureTranscript(v)
  const res = await structured({
    system: channelSystemPrompt(),
    prompt: `Write captions to cross-post this ${v.kind === 'short' ? 'Short (vertical video)' : 'video'} on X, LinkedIn, Instagram Reels and TikTok.
Title: ${v.title}
Description: ${v.description.slice(0, 800)}
${segs ? `Transcript:\n${transcriptText(segs, 5000)}` : ''}
${v.youtubeId ? `YouTube link (only for X and LinkedIn): https://youtu.be/${v.youtubeId}` : ''}
No em dashes. Max 3 hashtags per post.`,
    schema: CrossSchema,
    effort: 'low',
    maxTokens: 6000
  })
  saveDraft(videoId, 'crosspost', res.posts)
  return res.posts
}

export function latestCrossPosts(videoId: string): CrossPost[] | null {
  return latestDraft<CrossPost[]>(videoId, 'crosspost')
}

// Blog post from a video ----------------------------------------------------------------------------

const BlogSchema = z.object({
  title: z.string(),
  slug: z.string().describe('kebab-case'),
  summary: z.string().describe('one sentence for the meta description'),
  body: z.string().describe('The post in markdown: an intro, ## sections that follow the video, short paragraphs and lists, no H1. Insert {{image:N}} where screenshot N fits.'),
  images: z.array(z.object({ seconds: z.number(), alt: z.string() })).describe('2 to 4 moments in the video worth a screenshot, with alt text'),
  tags: z.array(z.string())
})

export const defaultBlogFolder = (): string => join(homedir(), 'Documents', 'YouTube Secretary', 'Blog')

export async function blogPost(videoId: string): Promise<{ folder: string; file: string }> {
  const v = db.getVideo(videoId)
  if (!v) throw new Error('Video not found')
  const segs = await ensureTranscript(v)
  if (!segs) throw new Error('This video needs a transcript (or YouTube captions) to become a blog post.')
  return runJob(`Writing a blog post for “${v.title}”`, async (report) => {
    report(0.1, 'Claude is writing')
    const links = listLinks()
    const res = await structured({
      system: channelSystemPrompt(),
      prompt: `Turn this video into a blog post for my site. Keep my voice, make it skimmable, and keep every concrete step. Link products with their real URLs if mentioned.
Video: ${v.title} (${fmtTime(v.durationS ?? 0)})
${v.youtubeId ? `YouTube: https://youtu.be/${v.youtubeId}` : ''}
Known links: ${links.map((l) => `${l.label} ${l.url}`).join('; ')}
Transcript:\n${transcriptText(segs)}`,
      schema: BlogSchema,
      effort: 'medium'
    })
    const slug = res.slug.replace(/[^a-z0-9-]/g, '').slice(0, 80) || v.id
    const folder = join(db.getSettings().blogFolder ?? defaultBlogFolder(), slug)
    mkdirSync(folder, { recursive: true })
    report(0.6, 'Taking screenshots')
    const images: string[] = []
    for (const [i, img] of res.images.entries()) {
      const name = `image-${i + 1}.jpg`
      if (v.filePath && existsSync(v.filePath)) {
        await run(bin('ffmpeg'), ['-y', '-ss', String(Math.max(0, img.seconds)), '-i', v.filePath, '-frames:v', '1', '-vf', 'scale=1600:-2', '-q:v', '3', join(folder, name)])
        images.push(`![${img.alt}](./${name})`)
      } else {
        images.push(`<!-- screenshot at ${fmtTime(img.seconds)}: ${img.alt} -->`)
      }
    }
    let body = res.body.replace(/\{\{image:(\d+)\}\}/g, (_, n) => images[Number(n) - 1] ?? '')
    if (v.youtubeId) body = `https://www.youtube.com/watch?v=${v.youtubeId}\n\n${body}`
    const front = ['---', `title: ${JSON.stringify(res.title)}`, `description: ${JSON.stringify(res.summary)}`, `date: ${new Date().toISOString().slice(0, 10)}`, `tags: [${res.tags.map((t) => JSON.stringify(t)).join(', ')}]`, v.youtubeId ? `youtube: ${v.youtubeId}` : '', '---'].filter(Boolean)
    const file = join(folder, 'index.md')
    writeFileSync(file, `${front.join('\n')}\n\n${body.trim()}\n`)
    db.logActivity('Wrote a blog post', v.id, null, { file }, false)
    changed('activity')
    return { folder, file }
  })
}
