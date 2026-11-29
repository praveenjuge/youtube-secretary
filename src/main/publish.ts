import { existsSync } from 'node:fs'
import * as db from './db'
import * as yt from './youtube'
import { activeThumbnail } from './thumbs'
import { listLinks } from './metadata'
import { runJob, changed } from './events'
import type { ChecklistItem, PublishInput, Video } from '@shared/types'

const CHAPTER_RE = /^\s*0:00\s+\S/m

async function linkOk(url: string): Promise<boolean> {
  try {
    const ctl = AbortSignal.timeout(6000)
    let res = await fetch(url, { method: 'HEAD', redirect: 'follow', signal: ctl })
    if (res.status === 405 || res.status === 403) res = await fetch(url, { method: 'GET', redirect: 'follow', signal: AbortSignal.timeout(6000) })
    return res.status < 400
  } catch {
    return false
  }
}

export async function checklist(videoId: string): Promise<ChecklistItem[]> {
  const v = db.getVideo(videoId)
  if (!v) throw new Error('Video not found')
  const items: ChecklistItem[] = []
  if (!v.youtubeId) items.push({ label: 'Video file attached', ok: !!v.filePath && existsSync(v.filePath) })
  items.push({ label: 'Title written (under 100 characters)', ok: v.title.trim().length > 0 && v.title.length <= 100 })
  items.push({ label: 'Description written', ok: v.description.trim().length >= 40 })
  if (v.kind === 'long' && (v.durationS ?? 0) >= 180) items.push({ label: 'Chapters in the description', ok: CHAPTER_RE.test(v.description) })
  if (v.kind === 'long') items.push({ label: 'Thumbnail picked', ok: !!activeThumbnail(videoId) })
  const urls = [...new Set(v.description.match(/https?:\/\/[^\s)]+/g) ?? [])]
  if (urls.length) {
    const results = await Promise.all(urls.map(linkOk))
    const bad = urls.filter((_, i) => !results[i])
    items.push({ label: bad.length ? `Links work (broken: ${bad.join(', ')})` : `All ${urls.length} links work`, ok: bad.length === 0 })
  } else {
    items.push({ label: 'Has at least one link', ok: listLinks().length === 0 })
  }
  if (v.scheduledAt && !v.youtubeId) items.push({ label: 'Publish time is in the future', ok: new Date(v.scheduledAt) > new Date() })
  return items
}

/**
 * Uploads a draft (or changes visibility/schedule of an existing video).
 * Scheduled videos are uploaded as private with publishAt, so YouTube publishes them itself.
 */
export async function publish(input: PublishInput): Promise<{ video: Video; warning: string | null }> {
  const v = db.getVideo(input.videoId)
  if (!v) throw new Error('Video not found')
  if (input.publishAt && new Date(input.publishAt) <= new Date()) throw new Error('Pick a publish time in the future.')
  let warning: string | null = null

  if (v.youtubeId) {
    await yt.setPrivacy(v.youtubeId, input.privacy, input.publishAt)
    const updated = db.updateVideo(v.id, {
      privacy: input.publishAt ? 'private' : input.privacy,
      scheduledAt: input.publishAt,
      stage: input.publishAt ? 'scheduled' : 'published'
    })
    db.logActivity(input.publishAt ? 'Scheduled on YouTube' : `Changed visibility to ${input.privacy}`, v.id, { privacy: v.privacy, scheduledAt: v.scheduledAt }, input, false)
    changed('videos')
    changed('activity')
    return { video: updated, warning }
  }

  if (!v.filePath || !existsSync(v.filePath)) throw new Error('Attach the video file first.')
  if (!v.title.trim()) throw new Error('Write a title first.')

  const youtubeId = await runJob(`Uploading “${v.title}”`, (report) =>
    yt.uploadVideo(v.filePath!, { title: v.title, description: v.description, tags: v.tags, privacy: input.privacy, publishAt: input.publishAt }, (f) =>
      report(Math.min(0.95, f), `${Math.round(f * 100)}% uploaded`)
    )
  )

  db.updateVideo(v.id, {
    youtubeId,
    privacy: input.publishAt ? 'private' : input.privacy,
    scheduledAt: input.publishAt,
    publishedAt: input.publishAt ? null : db.now(),
    stage: input.publishAt ? 'scheduled' : 'published'
  })
  db.logActivity(input.publishAt ? 'Uploaded and scheduled' : `Uploaded as ${input.privacy}`, v.id, null, { youtubeId, ...input }, false)

  const thumb = activeThumbnail(v.id)
  if (thumb) {
    try {
      await yt.setThumbnail(youtubeId, thumb.filePath)
      db.getDb().prepare('UPDATE thumbnails SET uploaded_at = ? WHERE id = ?').run(db.now(), thumb.id)
    } catch (err) {
      warning = `Uploaded, but the thumbnail failed: ${(err as Error).message}`
    }
  }

  // Google locks uploads from unverified API projects to private. Tell the user instead of failing silently.
  if (input.privacy !== 'private' || input.publishAt) {
    const remote = await yt.fetchVideo(youtubeId).catch(() => null)
    if (remote && remote.privacy === 'private' && !remote.scheduledAt && (input.publishAt || input.privacy !== 'private')) {
      warning =
        'YouTube kept this upload private (uploads from unverified Google API projects are locked to private). Open it in YouTube Studio to make it public or schedule it there.'
    }
  }
  changed('videos')
  changed('activity')
  return { video: db.getVideo(v.id)!, warning }
}
