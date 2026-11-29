import { z } from 'zod'
import * as db from './db'
import { structured } from './ai'
import { refreshPriority, auditVideo } from './audit'
import { channelSystemPrompt, ensureTranscript, transcriptText, footerText, saveVersion, applyVersion } from './metadata'
import * as yt from './youtube'
import { changed, runJob } from './events'
import type { ActivityEntry, Video } from '@shared/types'

export function refreshQueue(): Video[] {
  return db
    .listVideos()
    .filter((v) => v.youtubeId && v.privacy === 'public' && v.audit.length > 0)
    .sort((a, b) => refreshPriority(b) - refreshPriority(a))
}

const ChaptersSchema = z.object({
  chapters: z.array(z.object({ time: z.string(), label: z.string() })).describe('3 to 10 chapters, first at 0:00, at least 10 seconds apart, short labels')
})

/**
 * Low-risk fixes only: adds missing chapters (from captions) and the link footer, keeping
 * everything already written. Applied straight away when auto-apply is on, otherwise saved for review.
 */
export async function lowRiskFix(videoId: string, auto = db.getSettings().autoApplyLowRisk): Promise<{ applied: boolean; changes: string[] }> {
  const v = db.getVideo(videoId)
  if (!v?.youtubeId) throw new Error('Only published videos can be refreshed.')
  const codes = new Set(v.audit.map((i) => i.code))
  let desc = v.description.trim()
  const changes: string[] = []

  if (codes.has('no_chapters')) {
    const segs = await ensureTranscript(v)
    if (segs?.length) {
      const res = await structured({
        system: channelSystemPrompt(),
        prompt: `Write YouTube chapters for "${v.title}" from this transcript.\n${transcriptText(segs)}`,
        schema: ChaptersSchema,
        effort: 'low',
        maxTokens: 6000
      })
      const chapters = res.chapters.length && res.chapters[0].time !== '0:00' ? [{ time: '0:00', label: 'Intro' }, ...res.chapters] : res.chapters
      if (chapters.length >= 3) {
        const block = chapters.map((c) => `${c.time} ${c.label}`).join('\n')
        // Put chapters after the first paragraph, before any link footer.
        const footerStart = desc.search(/^(website|x \(twitter\)|x|twitter|dribbble|github)\s*:/im)
        desc = footerStart > 0 ? `${desc.slice(0, footerStart).trim()}\n\n${block}\n\n${desc.slice(footerStart).trim()}` : `${desc}\n\n${block}`
        changes.push('Added chapters')
      }
    }
  }
  const footer = footerText()
  if (footer && !footer.split('\n').every((line) => desc.includes(line.split(': ').pop() ?? line))) {
    const missing = footer.split('\n').filter((line) => !desc.includes(line.split(': ').pop() ?? line))
    if (missing.length) {
      desc = `${desc.trim()}\n\n${missing.join('\n')}`
      changes.push('Added link footer')
    }
  }
  if (!changes.length) return { applied: false, changes: [] }
  if (desc.length > 5000) throw new Error('The description would go over 5000 characters.')
  const ver = saveVersion(v.id, { title: v.title, description: desc.trim(), tags: v.tags }, 'ai')
  if (auto) await applyVersion(ver.id, true)
  return { applied: auto, changes }
}

export async function fixNext(count: number): Promise<{ fixed: number; skipped: number }> {
  const queue = refreshQueue().filter((v) => v.audit.some((i) => i.autoFixable))
  const targets = queue.slice(0, count)
  let fixed = 0
  let skipped = 0
  await runJob(`Refreshing ${targets.length} old videos`, async (report) => {
    for (const [i, v] of targets.entries()) {
      report(i / targets.length, v.title)
      try {
        const r = await lowRiskFix(v.id)
        if (r.changes.length) fixed++
        else skipped++
      } catch {
        skipped++
      }
    }
  })
  return { fixed, skipped }
}

// Activity log + undo ------------------------------------------------------------------------

type Row = { id: string; at: string; action: string; video_id: string | null; before: string | null; after: string | null; auto: number; reverted: number; title: string | null }

export function listActivity(limit = 200): ActivityEntry[] {
  return (
    db
      .getDb()
      .prepare('SELECT a.*, v.title FROM activity_log a LEFT JOIN videos v ON v.id = a.video_id ORDER BY a.at DESC LIMIT ?')
      .all(limit) as Row[]
  ).map((r) => ({
    id: r.id,
    at: r.at,
    action: r.action,
    videoId: r.video_id,
    videoTitle: r.title,
    before: r.before ? JSON.parse(r.before) : null,
    after: r.after ? JSON.parse(r.after) : null,
    auto: !!r.auto,
    reverted: !!r.reverted
  }))
}

/** Puts the previous title/description/tags back on YouTube for a metadata change. */
export async function undoActivity(id: string): Promise<void> {
  const e = listActivity(1000).find((x) => x.id === id)
  if (!e) throw new Error('Not found')
  if (e.reverted) throw new Error('Already undone.')
  const before = e.before as { title?: string; description?: string; tags?: string[] } | null
  if (!e.videoId || !before?.title || !e.action.includes('metadata')) throw new Error('Only title/description changes can be undone here.')
  const v = db.getVideo(e.videoId)!
  const data = { title: before.title, description: before.description ?? '', tags: before.tags ?? [] }
  if (v.youtubeId) await yt.updateMetadata(v.youtubeId, data)
  const updated = db.updateVideo(v.id, data)
  const { issues, score } = auditVideo(updated)
  db.updateVideo(v.id, { audit: issues, auditScore: score })
  db.getDb().prepare('UPDATE activity_log SET reverted = 1 WHERE id = ?').run(id)
  db.logActivity('Undid a metadata change', v.id, e.after, data, false)
  changed('videos')
  changed('activity')
}
