import * as db from './db'
import * as yt from './youtube'
import { auditVideo } from './audit'
import { runJob, changed } from './events'
import type { ChannelInfo } from '@shared/types'
import { seedLinksFromChannel } from './metadata'

export async function refreshChannel(): Promise<ChannelInfo> {
  const channel = await yt.getChannel()
  db.setKv('channel', channel)
  return channel
}

export function cachedChannel(): ChannelInfo | null {
  return db.getKv<ChannelInfo>('channel')
}

/** Pulls every upload with stats, stores it, and audits its metadata. */
export async function syncChannel(): Promise<{ imported: number }> {
  return runJob('Syncing your channel', async (report) => {
    await refreshChannel()
    const remote = await yt.fetchAllVideos((done, total) => report(done / total, `${done} of ${total} videos`))
    for (const r of remote) {
      const v = db.upsertYoutubeVideo(r)
      const { issues, score } = auditVideo(v)
      db.updateVideo(v.id, { audit: issues, auditScore: score })
      if (!db.getDb().prepare('SELECT 1 FROM metadata_versions WHERE video_id = ? LIMIT 1').get(v.id)) {
        db.getDb()
          .prepare('INSERT INTO metadata_versions (id, video_id, title, description, tags, source, created_at, applied_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
          .run(db.uid(), v.id, v.title, v.description, JSON.stringify(v.tags), 'youtube', db.now(), db.now())
      }
    }
    seedLinksFromChannel()
    db.setKv('lastSync', db.now())
    changed('videos')
    return { imported: remote.length }
  })
}

/** Re-pull one video after changing it on YouTube. */
export async function resyncVideo(youtubeId: string): Promise<void> {
  const r = await yt.fetchVideo(youtubeId)
  if (!r) return
  const v = db.upsertYoutubeVideo(r)
  const { issues, score } = auditVideo(v)
  db.updateVideo(v.id, { audit: issues, auditScore: score })
}
