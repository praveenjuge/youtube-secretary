import { createReadStream, statSync } from 'node:fs'
import { youtube, type youtube_v3 } from '@googleapis/youtube'
import { youtubeAnalytics } from '@googleapis/youtubeanalytics'
import { getAuth } from './google'
import type { ChannelInfo, Privacy, AnalyticsSummary, AnalyticsRow } from '@shared/types'

const yt = (): youtube_v3.Youtube => youtube({ version: 'v3', auth: getAuth() })
const yta = () => youtubeAnalytics({ version: 'v2', auth: getAuth() })

export function parseIsoDuration(iso: string | null | undefined): number {
  const m = /P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(iso ?? '')
  if (!m) return 0
  const [, d, h, min, s] = m.map((x) => Number(x ?? 0))
  return d * 86400 + h * 3600 + min * 60 + s
}

export async function getChannel(): Promise<ChannelInfo> {
  const res = await yt().channels.list({ part: ['snippet', 'statistics', 'contentDetails'], mine: true })
  const c = res.data.items?.[0]
  if (!c) throw new Error('No YouTube channel found for this Google account. Pick the channel when signing in.')
  return {
    id: c.id!,
    title: c.snippet?.title ?? '',
    handle: c.snippet?.customUrl ?? '',
    subscribers: Number(c.statistics?.subscriberCount ?? 0),
    views: Number(c.statistics?.viewCount ?? 0),
    videoCount: Number(c.statistics?.videoCount ?? 0),
    thumbnailUrl: c.snippet?.thumbnails?.default?.url ?? ''
  }
}

async function uploadsPlaylistId(): Promise<string> {
  const res = await yt().channels.list({ part: ['contentDetails'], mine: true })
  const id = res.data.items?.[0]?.contentDetails?.relatedPlaylists?.uploads
  if (!id) throw new Error('Could not find the uploads playlist.')
  return id
}

/** YouTube's API has no "is Short" flag. /shorts/{id} answers 200 for Shorts and redirects otherwise. */
async function isShort(id: string, durationS: number): Promise<boolean> {
  if (durationS > 180) return false
  try {
    const res = await fetch(`https://www.youtube.com/shorts/${id}`, { method: 'HEAD', redirect: 'manual' })
    return res.status === 200
  } catch {
    return durationS <= 60
  }
}

export interface RemoteVideo {
  youtubeId: string
  kind: 'long' | 'short'
  title: string
  description: string
  tags: string[]
  privacy: Privacy
  publishedAt: string | null
  scheduledAt: string | null
  durationS: number
  thumbnailUrl: string | null
  views: number
  likes: number
  commentCount: number
}

function toRemote(v: youtube_v3.Schema$Video, short: boolean): RemoteVideo {
  const thumbs = v.snippet?.thumbnails
  return {
    youtubeId: v.id!,
    kind: short ? 'short' : 'long',
    title: v.snippet?.title ?? '',
    description: v.snippet?.description ?? '',
    tags: v.snippet?.tags ?? [],
    privacy: (v.status?.privacyStatus as Privacy) ?? 'private',
    publishedAt: v.status?.publishAt ? null : (v.snippet?.publishedAt ?? null),
    scheduledAt: v.status?.publishAt ?? null,
    durationS: parseIsoDuration(v.contentDetails?.duration),
    thumbnailUrl: thumbs?.maxres?.url ?? thumbs?.high?.url ?? thumbs?.medium?.url ?? null,
    views: Number(v.statistics?.viewCount ?? 0),
    likes: Number(v.statistics?.likeCount ?? 0),
    commentCount: Number(v.statistics?.commentCount ?? 0)
  }
}

export async function fetchAllVideos(onProgress?: (done: number, total: number) => void): Promise<RemoteVideo[]> {
  const playlistId = await uploadsPlaylistId()
  const ids: string[] = []
  let pageToken: string | undefined
  do {
    const res = await yt().playlistItems.list({ part: ['contentDetails'], playlistId, maxResults: 50, pageToken })
    for (const it of res.data.items ?? []) if (it.contentDetails?.videoId) ids.push(it.contentDetails.videoId)
    pageToken = res.data.nextPageToken ?? undefined
  } while (pageToken)

  const out: RemoteVideo[] = []
  for (let i = 0; i < ids.length; i += 50) {
    const res = await yt().videos.list({
      part: ['snippet', 'contentDetails', 'statistics', 'status'],
      id: ids.slice(i, i + 50),
      maxResults: 50
    })
    const items = res.data.items ?? []
    const shorts = await Promise.all(items.map((v) => isShort(v.id!, parseIsoDuration(v.contentDetails?.duration))))
    items.forEach((v, idx) => out.push(toRemote(v, shorts[idx])))
    onProgress?.(Math.min(i + 50, ids.length), ids.length)
  }
  return out
}

export async function fetchVideo(youtubeId: string): Promise<RemoteVideo | null> {
  const res = await yt().videos.list({ part: ['snippet', 'contentDetails', 'statistics', 'status'], id: [youtubeId] })
  const v = res.data.items?.[0]
  if (!v) return null
  return toRemote(v, await isShort(v.id!, parseIsoDuration(v.contentDetails?.duration)))
}

/** Updates title/description/tags while keeping the existing category and other snippet fields. */
export async function updateMetadata(youtubeId: string, data: { title: string; description: string; tags: string[] }): Promise<void> {
  const res = await yt().videos.list({ part: ['snippet'], id: [youtubeId] })
  const snippet = res.data.items?.[0]?.snippet
  if (!snippet) throw new Error('Video not found on YouTube.')
  await yt().videos.update({
    part: ['snippet'],
    requestBody: {
      id: youtubeId,
      snippet: {
        title: data.title,
        description: data.description,
        tags: data.tags,
        categoryId: snippet.categoryId,
        defaultLanguage: snippet.defaultLanguage,
        defaultAudioLanguage: snippet.defaultAudioLanguage
      }
    }
  })
}

export async function setThumbnail(youtubeId: string, filePath: string): Promise<void> {
  const mimeType = filePath.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg'
  await yt().thumbnails.set({ videoId: youtubeId, media: { mimeType, body: createReadStream(filePath) } })
}

export async function uploadVideo(
  filePath: string,
  meta: { title: string; description: string; tags: string[]; privacy: Privacy; publishAt: string | null },
  onProgress?: (fraction: number) => void
): Promise<string> {
  const size = statSync(filePath).size
  const res = await yt().videos.insert(
    {
      part: ['snippet', 'status'],
      notifySubscribers: meta.privacy === 'public' || !!meta.publishAt,
      requestBody: {
        snippet: { title: meta.title, description: meta.description, tags: meta.tags, categoryId: '28' },
        status: {
          privacyStatus: meta.publishAt ? 'private' : meta.privacy,
          publishAt: meta.publishAt ?? undefined,
          selfDeclaredMadeForKids: false
        }
      },
      media: { body: createReadStream(filePath) }
    },
    { onUploadProgress: (e: { bytesRead: number }) => onProgress?.(e.bytesRead / size) }
  )
  if (!res.data.id) throw new Error('Upload finished without a video ID.')
  return res.data.id
}

export async function setPrivacy(youtubeId: string, privacy: Privacy, publishAt: string | null): Promise<void> {
  await yt().videos.update({
    part: ['status'],
    requestBody: {
      id: youtubeId,
      status: { privacyStatus: publishAt ? 'private' : privacy, publishAt: publishAt ?? undefined, selfDeclaredMadeForKids: false }
    }
  })
}

// Comments ---------------------------------------------------------------------

export interface RemoteThread {
  id: string
  videoYoutubeId: string
  author: string
  authorChannelId: string
  text: string
  publishedAt: string
  likeCount: number
  replyCount: number
  ownerReplied: boolean
}

export async function fetchCommentThreads(channelId: string): Promise<RemoteThread[]> {
  const out: RemoteThread[] = []
  let pageToken: string | undefined
  let pages = 0
  do {
    const res = await yt().commentThreads.list({
      part: ['snippet', 'replies'],
      allThreadsRelatedToChannelId: channelId,
      maxResults: 100,
      order: 'time',
      textFormat: 'plainText',
      pageToken
    })
    for (const t of res.data.items ?? []) {
      const top = t.snippet?.topLevelComment?.snippet
      if (!top) continue
      const replies = t.replies?.comments ?? []
      out.push({
        id: t.id!,
        videoYoutubeId: t.snippet?.videoId ?? '',
        author: top.authorDisplayName ?? '',
        authorChannelId: top.authorChannelId?.value ?? '',
        text: top.textDisplay ?? top.textOriginal ?? '',
        publishedAt: top.publishedAt ?? '',
        likeCount: top.likeCount ?? 0,
        replyCount: t.snippet?.totalReplyCount ?? 0,
        ownerReplied: replies.some((r) => r.snippet?.authorChannelId?.value === channelId)
      })
    }
    pageToken = res.data.nextPageToken ?? undefined
    pages++
  } while (pageToken && pages < 5)
  return out
}

export async function replyToComment(parentId: string, text: string): Promise<void> {
  await yt().comments.insert({ part: ['snippet'], requestBody: { snippet: { parentId, textOriginal: text } } })
}

// Analytics --------------------------------------------------------------------

export async function fetchAnalytics(start: string, end: string, titles: Map<string, string>): Promise<AnalyticsSummary> {
  const api = yta()
  const [totalsRes, dailyRes, topRes] = await Promise.all([
    api.reports.query({ ids: 'channel==MINE', startDate: start, endDate: end, metrics: 'views,estimatedMinutesWatched,subscribersGained' }),
    api.reports.query({ ids: 'channel==MINE', startDate: start, endDate: end, metrics: 'views', dimensions: 'day', sort: 'day' }),
    api.reports.query({
      ids: 'channel==MINE',
      startDate: start,
      endDate: end,
      metrics: 'views,estimatedMinutesWatched,averageViewDuration,likes,subscribersGained',
      dimensions: 'video',
      sort: '-views',
      maxResults: 15
    })
  ])
  const t = (totalsRes.data.rows?.[0] ?? [0, 0, 0]) as number[]
  const top: AnalyticsRow[] = ((topRes.data.rows ?? []) as (string | number)[][]).map((r) => ({
    youtubeId: String(r[0]),
    title: titles.get(String(r[0])) ?? String(r[0]),
    views: Number(r[1]),
    minutesWatched: Number(r[2]),
    avgViewDurationS: Number(r[3]),
    likes: Number(r[4]),
    subscribersGained: Number(r[5])
  }))
  return {
    start,
    end,
    totals: { views: Number(t[0] ?? 0), minutesWatched: Number(t[1] ?? 0), subscribersGained: Number(t[2] ?? 0) },
    daily: ((dailyRes.data.rows ?? []) as (string | number)[][]).map((r) => ({ date: String(r[0]), views: Number(r[1]) })),
    top
  }
}
