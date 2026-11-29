import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { existsSync, mkdirSync, statSync, rmSync } from 'node:fs'
import { join, extname } from 'node:path'
import { app } from 'electron'
import { z } from 'zod'
import * as db from './db'
import * as yt from './youtube'
import { structured } from './ai'
import { channelSystemPrompt, ensureTranscript, transcriptText, saveDraft, latestDraft } from './metadata'
import { bin } from './media'
import { changed } from './events'
import type { Thumbnail, ThumbnailConcept } from '@shared/types'

const run = promisify(execFile)
const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'])

const ConceptsSchema = z.object({
  concepts: z
    .array(
      z.object({
        name: z.string().describe('2-4 word name for the concept'),
        imagePrompt: z
          .string()
          .describe('A complete prompt for an image model, 16:9 YouTube thumbnail, describing composition, subject, colors, style. Include the overlay text in quotes if it should be rendered in the image.'),
        overlayText: z.string().describe('2 to 4 big words for the thumbnail, different from the title'),
        layout: z.string().describe('One line on where things go: text left, UI screenshot right, etc.')
      })
    )
    .describe('Exactly 3 distinct concepts')
})

export async function thumbnailConcepts(videoId: string): Promise<ThumbnailConcept[]> {
  const v = db.getVideo(videoId)
  if (!v) throw new Error('Video not found')
  const segs = await ensureTranscript(v)
  const recent = db
    .listVideos()
    .filter((x) => x.youtubeId && x.privacy === 'public')
    .slice(0, 8)
    .map((x) => x.title)
  const res = await structured({
    system: channelSystemPrompt(),
    prompt: `Create 3 thumbnail concepts for this video. I make thumbnails in a separate image tool, so give me prompts I can paste there.
My current thumbnails are plain screen grabs of Figma/UI with no text, and they blend in. I want them to stand out in a feed while still feeling clean, designer-made and honest (UI/design content, dark macOS look works well).
Title: ${v.title}
${v.notes ? `Notes: ${v.notes}` : ''}
${segs ? `Transcript excerpt:\n${transcriptText(segs, 6000)}` : ''}
Recent video titles (so the concepts differ from them): ${recent.join('; ')}`,
    schema: ConceptsSchema,
    effort: 'medium'
  })
  saveDraft(videoId, 'thumbnails', res.concepts)
  return res.concepts
}

export function latestConcepts(videoId: string): ThumbnailConcept[] | null {
  return latestDraft<ThumbnailConcept[]>(videoId, 'thumbnails')
}

type ThumbRow = { id: string; video_id: string; file_path: string; overlay_text: string; prompt: string; is_active: number; created_at: string; uploaded_at: string | null }
const toThumb = (r: ThumbRow): Thumbnail => ({
  id: r.id,
  videoId: r.video_id,
  filePath: r.file_path,
  overlayText: r.overlay_text,
  prompt: r.prompt,
  isActive: !!r.is_active,
  createdAt: r.created_at,
  uploadedAt: r.uploaded_at
})

export function listThumbnails(videoId: string): Thumbnail[] {
  return (db.getDb().prepare('SELECT * FROM thumbnails WHERE video_id = ? ORDER BY created_at DESC').all(videoId) as ThumbRow[]).map(toThumb)
}

export function activeThumbnail(videoId: string): Thumbnail | null {
  return listThumbnails(videoId).find((t) => t.isActive) ?? null
}

/**
 * Copies an image into the app and normalises it to what YouTube accepts:
 * 1280x720 JPEG under 2 MB (cropped to fill 16:9).
 */
export async function addThumbnail(videoId: string, source: string, meta: { overlayText?: string; prompt?: string } = {}): Promise<Thumbnail[]> {
  if (!existsSync(source) || !IMAGE_EXT.has(extname(source).toLowerCase())) throw new Error('Pick an image file (PNG, JPG, WebP).')
  const dir = join(app.getPath('userData'), 'thumbnails', videoId)
  mkdirSync(dir, { recursive: true })
  const id = db.uid()
  const out = join(dir, `${id}.jpg`)
  for (const q of [2, 4, 7, 10]) {
    await run(bin('ffmpeg'), ['-y', '-i', source, '-vf', 'scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720', '-frames:v', '1', '-q:v', String(q), out])
    if (statSync(out).size < 2_000_000) break
  }
  if (statSync(out).size >= 2_000_000) throw new Error('Could not get this image under YouTube’s 2 MB limit.')
  const first = listThumbnails(videoId).length === 0
  db.getDb()
    .prepare('INSERT INTO thumbnails (id, video_id, file_path, overlay_text, prompt, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(id, videoId, out, meta.overlayText ?? '', meta.prompt ?? '', first ? 1 : 0, db.now())
  changed('videos')
  return listThumbnails(videoId)
}

export function setActiveThumbnail(thumbId: string): Thumbnail[] {
  const r = db.getDb().prepare('SELECT video_id FROM thumbnails WHERE id = ?').get(thumbId) as { video_id: string } | undefined
  if (!r) throw new Error('Thumbnail not found')
  db.getDb().prepare('UPDATE thumbnails SET is_active = (id = ?) WHERE video_id = ?').run(thumbId, r.video_id)
  changed('videos')
  return listThumbnails(r.video_id)
}

export function deleteThumbnail(thumbId: string): Thumbnail[] {
  const r = db.getDb().prepare('SELECT * FROM thumbnails WHERE id = ?').get(thumbId) as ThumbRow | undefined
  if (!r) return []
  db.getDb().prepare('DELETE FROM thumbnails WHERE id = ?').run(thumbId)
  rmSync(r.file_path, { force: true })
  if (r.is_active) {
    const next = listThumbnails(r.video_id)[0]
    if (next) setActiveThumbnail(next.id)
  }
  changed('videos')
  return listThumbnails(r.video_id)
}

/** Sets the active thumbnail on YouTube. */
export async function pushThumbnail(videoId: string): Promise<void> {
  const v = db.getVideo(videoId)
  const t = activeThumbnail(videoId)
  if (!v?.youtubeId) throw new Error('This video is not on YouTube yet.')
  if (!t) throw new Error('Pick a thumbnail first.')
  await yt.setThumbnail(v.youtubeId, t.filePath)
  db.getDb().prepare('UPDATE thumbnails SET uploaded_at = ? WHERE id = ?').run(db.now(), t.id)
  db.logActivity('Set thumbnail on YouTube', videoId, { thumbnailUrl: v.thumbnailUrl }, { file: t.filePath }, false)
  changed('videos')
  changed('activity')
}
