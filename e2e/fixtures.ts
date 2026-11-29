import { execFileSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir, homedir } from 'node:os'
import { join } from 'node:path'

export const REAL_MODEL = join(homedir(), 'Library/Application Support/YouTube Secretary/models/ggml-base.en.bin')

/** Makes a short spoken test recording with macOS `say` + ffmpeg. Vertical when `short` is true. */
export function makeRecording(dir: string, name: string, text: string, short = false): string {
  const work = mkdtempSync(join(tmpdir(), 'yts-rec-'))
  const aiff = join(work, 'voice.aiff')
  execFileSync('say', ['-o', aiff, text])
  const out = join(dir, name)
  const size = short ? '720x1280' : '1280x720'
  execFileSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', `testsrc2=size=${size}:rate=30`, '-i', aiff, '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', `${out}.tmp.mp4`], { stdio: 'ignore' })
  execFileSync('mv', [`${out}.tmp.mp4`, out])
  return out
}
