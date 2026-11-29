import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, watch, createWriteStream, renameSync, rmSync, type FSWatcher } from 'node:fs'
import { join, extname, basename } from 'node:path'
import { tmpdir } from 'node:os'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { app } from 'electron'
import * as db from './db'
import { changed, runJob } from './events'
import type { TranscriptSegment } from '@shared/types'
import { notify } from './secretary'

const run = promisify(execFile)
export const VIDEO_EXT = new Set(['.mp4', '.mov', '.m4v', '.webm', '.mkv'])

/** GUI apps don't inherit the shell PATH, so look in the usual Homebrew places. */
export function bin(name: 'ffmpeg' | 'ffprobe' | 'whisper-cli'): string {
  for (const dir of ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin']) {
    const p = join(dir, name)
    if (existsSync(p)) return p
  }
  throw new Error(`${name} is not installed. Run: brew install ${name === 'whisper-cli' ? 'whisper-cpp' : 'ffmpeg'}`)
}

export async function probeDuration(file: string): Promise<number> {
  const { stdout } = await run(bin('ffprobe'), ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file])
  return Math.round(Number(stdout.trim()) || 0)
}

export async function probeSize(file: string): Promise<{ width: number; height: number }> {
  const { stdout } = await run(bin('ffprobe'), ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0:s=x', file])
  const [width, height] = stdout.trim().split('x').map(Number)
  return { width, height }
}

// Whisper model ---------------------------------------------------------------------

const MODEL_NAME = 'ggml-base.en.bin'
const MODEL_URL = `https://huggingface.co/ggerganov/whisper.cpp/resolve/main/${MODEL_NAME}`

export const defaultModelPath = (): string => join(app.getPath('userData'), 'models', MODEL_NAME)

export function modelPath(): string | null {
  const configured = db.getSettings().whisperModelPath
  if (configured && existsSync(configured)) return configured
  return existsSync(defaultModelPath()) ? defaultModelPath() : null
}

export async function downloadModel(): Promise<string> {
  return runJob('Downloading Whisper model', async (report) => {
    const dest = defaultModelPath()
    mkdirSync(join(dest, '..'), { recursive: true })
    const res = await fetch(MODEL_URL)
    if (!res.ok || !res.body) throw new Error(`Download failed (${res.status})`)
    const total = Number(res.headers.get('content-length') ?? 0)
    let got = 0
    const tmp = `${dest}.part`
    const counter = new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, ctl) {
        got += chunk.byteLength
        if (total) report(got / total, `${Math.round(got / 1e6)} of ${Math.round(total / 1e6)} MB`)
        ctl.enqueue(chunk)
      }
    })
    await pipeline(Readable.fromWeb(res.body.pipeThrough(counter) as never), createWriteStream(tmp))
    renameSync(tmp, dest)
    db.setSettings({ whisperModelPath: dest })
    changed('settings')
    return dest
  })
}

// Transcription ------------------------------------------------------------------------

const running = new Set<string>()

export async function transcribe(videoId: string): Promise<TranscriptSegment[]> {
  const v = db.getVideo(videoId)
  if (!v?.filePath) throw new Error('This video has no file attached.')
  if (!existsSync(v.filePath)) throw new Error('The video file is missing.')
  const model = modelPath()
  if (!model) throw new Error('Download the Whisper model in Settings first.')
  if (running.has(videoId)) throw new Error('Already transcribing this video.')
  running.add(videoId)
  db.updateVideo(videoId, { transcriptStatus: 'running' })
  changed('videos')
  const work = join(tmpdir(), `yts-${videoId}`)
  mkdirSync(work, { recursive: true })
  try {
    return await runJob(`Transcribing “${v.title}”`, async (report) => {
      report(0.05, 'Extracting audio')
      const wav = join(work, 'audio.wav')
      await run(bin('ffmpeg'), ['-y', '-i', v.filePath!, '-vn', '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wav], { maxBuffer: 1 << 26 })
      report(0.2, 'Listening (this can take a minute)')
      const out = join(work, 'out')
      await run(bin('whisper-cli'), ['-m', model, '-f', wav, '-oj', '-of', out, '-np', '-t', '6', '-l', 'en'], { maxBuffer: 1 << 26 })
      const json = JSON.parse(readFileSync(`${out}.json`, 'utf8')) as { transcription: { offsets: { from: number; to: number }; text: string }[] }
      const segs: TranscriptSegment[] = json.transcription
        .map((t) => ({ start: t.offsets.from / 1000, end: t.offsets.to / 1000, text: t.text.trim() }))
        .filter((s) => s.text && !/^\[.*\]$/.test(s.text))
      const durationS = await probeDuration(v.filePath!)
      db.updateVideo(videoId, { transcript: segs, transcriptStatus: 'done', durationS })
      changed('videos')
      notify(`transcript:${videoId}`, 'Transcript ready', `“${v.title}” is ready for titles, chapters and Shorts.`, `video/${videoId}`)
      return segs
    })
  } catch (err) {
    db.updateVideo(videoId, { transcriptStatus: 'error' })
    changed('videos')
    throw err
  } finally {
    running.delete(videoId)
    rmSync(work, { recursive: true, force: true })
  }
}

// Recordings folder watcher ----------------------------------------------------------------

let watcher: FSWatcher | null = null
const pending = new Map<string, NodeJS.Timeout>()

const titleFromFile = (file: string): string =>
  basename(file, extname(file))
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/** Waits until the file stops growing (the recorder is done writing). */
function whenStable(file: string, cb: () => void): void {
  clearTimeout(pending.get(file))
  let last = -1
  const check = (): void => {
    if (!existsSync(file)) return pending.delete(file) as unknown as void
    const size = statSync(file).size
    if (size > 0 && size === last) {
      pending.delete(file)
      cb()
    } else {
      last = size
      pending.set(file, setTimeout(check, 2000))
    }
  }
  pending.set(file, setTimeout(check, 1000))
}

async function ingest(file: string): Promise<void> {
  if (db.getVideoByFile(file)) return
  let durationS: number | null = null
  let kind: 'long' | 'short' = 'long'
  try {
    durationS = await probeDuration(file)
    const { width, height } = await probeSize(file)
    if (height > width && durationS <= 180) kind = 'short'
  } catch {
    // unreadable yet: still track it
  }
  const v = db.createVideo({ title: titleFromFile(file), kind, stage: 'recorded', filePath: file })
  db.updateVideo(v.id, { durationS })
  db.logActivity('Found a new recording', v.id, null, { file }, true)
  changed('videos')
  if (modelPath()) void transcribe(v.id).catch(() => undefined)
}

export function scanFolder(folder: string): number {
  if (!existsSync(folder)) return 0
  let found = 0
  for (const name of readdirSync(folder)) {
    const file = join(folder, name)
    if (name.startsWith('.') || !VIDEO_EXT.has(extname(name).toLowerCase())) continue
    if (db.getVideoByFile(file)) continue
    found++
    whenStable(file, () => void ingest(file))
  }
  return found
}

export function startWatcher(): void {
  watcher?.close()
  watcher = null
  const folder = db.getSettings().recordingsFolder
  if (!folder || !existsSync(folder)) return
  scanFolder(folder)
  watcher = watch(folder, (_event, name) => {
    if (!name || name.startsWith('.') || !VIDEO_EXT.has(extname(name).toLowerCase())) return
    const file = join(folder, name)
    if (existsSync(file) && !db.getVideoByFile(file)) whenStable(file, () => void ingest(file))
  })
}

export function stopWatcher(): void {
  watcher?.close()
  watcher = null
  for (const t of pending.values()) clearTimeout(t)
  pending.clear()
}
