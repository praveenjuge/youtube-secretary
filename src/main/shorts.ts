import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { app, BrowserWindow } from 'electron'
import { z } from 'zod'
import * as db from './db'
import { structured } from './ai'
import { channelSystemPrompt, transcriptText, saveDraft, latestDraft, fmtTime } from './metadata'
import { bin, probeSize } from './media'
import { changed, runJob } from './events'
import type { ClipSuggestion, ShortClip, TranscriptSegment } from '@shared/types'

const run = promisify(execFile)

// Clip suggestions ------------------------------------------------------------------------

const ClipsSchema = z.object({
  clips: z
    .array(
      z.object({
        start: z.number().describe('start in seconds, at the start of a sentence'),
        end: z.number().describe('end in seconds, at the end of a sentence; 20 to 59 seconds after start'),
        hook: z.string().describe('the first line a viewer hears/reads, why they keep watching'),
        title: z.string().describe('Short title under 60 characters, in my style'),
        reason: z.string().describe('one line on why this works as a standalone Short')
      })
    )
    .describe('3 to 5 self-contained moments that work without the rest of the video')
})

export async function suggestClips(parentId: string): Promise<ClipSuggestion[]> {
  const v = db.getVideo(parentId)
  if (!v) throw new Error('Video not found')
  if (!v.transcript?.length) throw new Error('Transcribe this video first so Claude can find the best moments.')
  const res = await structured({
    system: channelSystemPrompt(),
    prompt: `Find the best Shorts in this video. Each must stand on its own, start strong, and be under 60 seconds.
Video: ${v.title} (${fmtTime(v.durationS ?? 0)})
Transcript:\n${transcriptText(v.transcript)}`,
    schema: ClipsSchema,
    effort: 'medium'
  })
  const max = v.durationS ?? Infinity
  const clips = res.clips
    .map((c) => ({ ...c, start: Math.max(0, c.start), end: Math.min(max, c.end, c.start + 59) }))
    .filter((c) => c.end - c.start >= 5)
  saveDraft(parentId, 'clips', clips)
  return clips
}

export function latestClipSuggestions(parentId: string): ClipSuggestion[] | null {
  return latestDraft<ClipSuggestion[]>(parentId, 'clips')
}

// Clips -------------------------------------------------------------------------------------

type ClipRow = {
  id: string
  parent_id: string
  start: number
  end: number
  title: string
  hook: string
  crop_x: number
  captions: number
  output_path: string | null
  status: string
  short_video_id: string | null
  error: string | null
}
const toClip = (r: ClipRow): ShortClip => ({
  id: r.id,
  parentId: r.parent_id,
  start: r.start,
  end: r.end,
  title: r.title,
  hook: r.hook,
  cropX: r.crop_x,
  captions: !!r.captions,
  outputPath: r.output_path,
  status: r.status as ShortClip['status'],
  shortVideoId: r.short_video_id,
  error: r.error
})

export function listClips(parentId: string): ShortClip[] {
  return (db.getDb().prepare('SELECT * FROM clips WHERE parent_id = ? ORDER BY start').all(parentId) as ClipRow[]).map(toClip)
}

function getClip(id: string): ShortClip {
  const r = db.getDb().prepare('SELECT * FROM clips WHERE id = ?').get(id) as ClipRow | undefined
  if (!r) throw new Error('Clip not found')
  return toClip(r)
}

export function saveClip(c: Pick<ShortClip, 'parentId' | 'start' | 'end' | 'title' | 'hook'> & Partial<Pick<ShortClip, 'id' | 'cropX' | 'captions'>>): ShortClip[] {
  if (c.end - c.start > 60) throw new Error('Shorts must be 60 seconds or less.')
  if (c.end <= c.start) throw new Error('The end must be after the start.')
  const id = c.id ?? db.uid()
  db.getDb()
    .prepare(
      `INSERT INTO clips (id, parent_id, start, end, title, hook, crop_x, captions) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET start = excluded.start, end = excluded.end, title = excluded.title, hook = excluded.hook,
       crop_x = excluded.crop_x, captions = excluded.captions`
    )
    .run(id, c.parentId, c.start, c.end, c.title, c.hook, c.cropX ?? 0.5, c.captions === false ? 0 : 1)
  changed('videos')
  return listClips(c.parentId)
}

export function deleteClip(id: string): ShortClip[] {
  const c = getClip(id)
  db.getDb().prepare('DELETE FROM clips WHERE id = ?').run(id)
  changed('videos')
  return listClips(c.parentId)
}

// Captions as images (this ffmpeg build has no text filters, so Chromium draws them) -----------

interface Caption {
  start: number
  end: number
  text: string
}

/** Splits transcript lines in the clip range into short on-screen chunks (≤5 words), timed proportionally. */
export function captionChunks(segs: TranscriptSegment[], from: number, to: number): Caption[] {
  const out: Caption[] = []
  for (const s of segs) {
    if (s.end <= from || s.start >= to) continue
    const words = s.text.split(/\s+/).filter(Boolean)
    const n = Math.ceil(words.length / 5)
    const dur = (s.end - s.start) / Math.max(1, n)
    for (let i = 0; i < n; i++) {
      const a = s.start + i * dur
      const z = a + dur
      if (z <= from || a >= to) continue
      out.push({ start: Math.max(0, a - from), end: Math.min(to, z) - from, text: words.slice(i * 5, i * 5 + 5).join(' ') })
    }
  }
  return out
}

const esc = (t: string): string => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

async function renderCaptions(captions: Caption[], dir: string): Promise<string[]> {
  const win = new BrowserWindow({ show: false, width: 1080, height: 360, transparent: true, frame: false, webPreferences: { offscreen: true } })
  const files: string[] = []
  try {
    for (const [i, c] of captions.entries()) {
      const html = `<html><body style="margin:0;background:transparent;display:flex;align-items:center;justify-content:center;height:360px">
        <div style="font:800 76px -apple-system,'SF Pro Display',sans-serif;color:#fff;text-align:center;padding:0 60px;line-height:1.1;
        -webkit-text-stroke:3px #000;paint-order:stroke fill;text-shadow:0 6px 18px rgba(0,0,0,.6)">${esc(c.text)}</div></body></html>`
      await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
      await new Promise((r) => setTimeout(r, 60))
      const img = await win.webContents.capturePage()
      const file = join(dir, `cap${i}.png`)
      writeFileSync(file, img.resize({ width: 1080, height: 360 }).toPNG())
      files.push(file)
    }
  } finally {
    win.destroy()
  }
  return files
}

// Export ----------------------------------------------------------------------------------------

export async function exportClip(clipId: string): Promise<ShortClip> {
  const clip = getClip(clipId)
  const parent = db.getVideo(clip.parentId)
  if (!parent?.filePath || !existsSync(parent.filePath)) throw new Error('The long video’s file is needed to cut Shorts. Attach it on the Details tab.')
  db.getDb().prepare("UPDATE clips SET status = 'exporting', error = NULL WHERE id = ?").run(clipId)
  changed('videos')
  const work = join(tmpdir(), `yts-clip-${clipId}`)
  mkdirSync(work, { recursive: true })
  const outDir = join(app.getPath('userData'), 'clips')
  mkdirSync(outDir, { recursive: true })
  const out = join(outDir, `${clipId}.mp4`)
  try {
    await runJob(`Cutting Short “${clip.title}”`, async (report) => {
      const { width, height } = await probeSize(parent.filePath!)
      const duration = clip.end - clip.start
      // 9:16 crop: full height for landscape sources, positioned by cropX (0 = left, 1 = right).
      const cropW = Math.min(width, Math.round((height * 9) / 16 / 2) * 2)
      const x = Math.round((width - cropW) * Math.min(1, Math.max(0, clip.cropX)))
      const base = `[0:v]crop=${cropW}:${height}:${x}:0,scale=1080:1920,setsar=1[v0]`
      const caps = clip.captions && parent.transcript ? captionChunks(parent.transcript, clip.start, clip.end) : []
      report(0.1, caps.length ? 'Drawing captions' : 'Cutting')
      const pngs = caps.length ? await renderCaptions(caps, work) : []
      const chain = [base]
      pngs.forEach((_, i) => {
        const c = caps[i]
        chain.push(`[v${i}][${i + 1}:v]overlay=0:1240:enable='between(t,${c.start.toFixed(2)},${c.end.toFixed(2)})'[v${i + 1}]`)
      })
      const args = ['-y', '-ss', String(clip.start), '-t', String(duration), '-i', parent.filePath!]
      for (const p of pngs) args.push('-i', p)
      args.push('-filter_complex', chain.join(';'), '-map', `[v${pngs.length}]`, '-map', '0:a?', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', out)
      report(0.4, 'Encoding')
      await run(bin('ffmpeg'), args, { maxBuffer: 1 << 26 })
    })

    // The exported file becomes its own Short in the pipeline, linked to the long video.
    let shortId = clip.shortVideoId
    const description = [clip.hook, parent.youtubeId ? `Full video: https://youtu.be/${parent.youtubeId}` : ''].filter(Boolean).join('\n\n')
    const transcript = parent.transcript
      ?.filter((s) => s.end > clip.start && s.start < clip.end)
      .map((s) => ({ start: Math.max(0, s.start - clip.start), end: Math.min(clip.end, s.end) - clip.start, text: s.text }))
    if (!shortId || !db.getVideo(shortId)) {
      const sv = db.createVideo({ title: clip.title, kind: 'short', stage: 'ready', parentId: parent.id, filePath: out })
      shortId = sv.id
    }
    db.updateVideo(shortId, { filePath: out, title: clip.title, description, durationS: Math.round(clip.end - clip.start), transcript: transcript ?? null, transcriptStatus: transcript ? 'done' : 'none' })
    db.getDb().prepare("UPDATE clips SET status = 'done', output_path = ?, short_video_id = ? WHERE id = ?").run(out, shortId, clipId)
    db.logActivity('Cut a Short from a long video', shortId, null, { parent: parent.title, start: clip.start, end: clip.end }, false)
    changed('videos')
    return getClip(clipId)
  } catch (err) {
    db.getDb().prepare("UPDATE clips SET status = 'error', error = ? WHERE id = ?").run((err as Error).message.slice(0, 500), clipId)
    changed('videos')
    throw err
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}
