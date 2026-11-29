import { youtube } from '@googleapis/youtube'
import { getAuth } from './google'
import type { TranscriptSegment } from '@shared/types'

const toSeconds = (t: string): number => {
  const [h, m, s] = t.replace(',', '.').split(':')
  return Number(h) * 3600 + Number(m) * 60 + Number(s)
}

export function parseVtt(vtt: string): TranscriptSegment[] {
  const out: TranscriptSegment[] = []
  const blocks = vtt.replace(/\r/g, '').split('\n\n')
  for (const b of blocks) {
    const lines = b.split('\n')
    const i = lines.findIndex((l) => l.includes('-->'))
    if (i === -1) continue
    const [a, z] = lines[i].split('-->').map((x) => x.trim().split(' ')[0])
    const text = lines
      .slice(i + 1)
      .join(' ')
      .replace(/<[^>]+>/g, '')
      .trim()
    if (!text) continue
    const prev = out[out.length - 1]
    if (prev && prev.text === text) continue
    out.push({ start: toSeconds(a.length <= 9 ? `00:${a}` : a), end: toSeconds(z.length <= 9 ? `00:${z}` : z), text })
  }
  return out
}

/** Downloads the owner's caption track (manual first, then auto-generated) as transcript segments. */
export async function fetchCaptions(youtubeId: string): Promise<TranscriptSegment[] | null> {
  const yt = youtube({ version: 'v3', auth: getAuth() })
  const list = await yt.captions.list({ part: ['snippet'], videoId: youtubeId })
  const tracks = list.data.items ?? []
  const pick = tracks.find((t) => t.snippet?.trackKind !== 'asr') ?? tracks.find((t) => t.snippet?.trackKind === 'asr')
  if (!pick?.id) return null
  const res = await yt.captions.download({ id: pick.id, tfmt: 'vtt' }, { responseType: 'text' })
  const text = typeof res.data === 'string' ? res.data : String(res.data)
  const segs = parseVtt(text)
  return segs.length ? segs : null
}
