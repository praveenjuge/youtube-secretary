import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import type { Video, VideoPatch, NewVideoInput, AuditIssue, TranscriptSegment, Settings } from '@shared/types'

let db: DatabaseSync

const SCHEMA = `
CREATE TABLE IF NOT EXISTS videos (
  id TEXT PRIMARY KEY,
  youtube_id TEXT UNIQUE,
  kind TEXT NOT NULL DEFAULT 'long',
  parent_id TEXT,
  title TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '[]',
  stage TEXT NOT NULL DEFAULT 'idea',
  privacy TEXT NOT NULL DEFAULT 'private',
  published_at TEXT,
  scheduled_at TEXT,
  duration_s INTEGER,
  thumbnail_url TEXT,
  views INTEGER NOT NULL DEFAULT 0,
  likes INTEGER NOT NULL DEFAULT 0,
  comment_count INTEGER NOT NULL DEFAULT 0,
  file_path TEXT UNIQUE,
  transcript TEXT,
  transcript_status TEXT NOT NULL DEFAULT 'none',
  notes TEXT NOT NULL DEFAULT '',
  audit TEXT NOT NULL DEFAULT '[]',
  audit_score INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS metadata_versions (
  id TEXT PRIMARY KEY,
  video_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  tags TEXT NOT NULL,
  source TEXT NOT NULL,
  created_at TEXT NOT NULL,
  applied_at TEXT
);
CREATE TABLE IF NOT EXISTS ai_drafts (
  id TEXT PRIMARY KEY,
  video_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS thumbnails (
  id TEXT PRIMARY KEY,
  video_id TEXT NOT NULL,
  file_path TEXT NOT NULL,
  overlay_text TEXT NOT NULL DEFAULT '',
  prompt TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  uploaded_at TEXT
);
CREATE TABLE IF NOT EXISTS clips (
  id TEXT PRIMARY KEY,
  parent_id TEXT NOT NULL,
  start REAL NOT NULL,
  end REAL NOT NULL,
  title TEXT NOT NULL,
  hook TEXT NOT NULL DEFAULT '',
  crop_x REAL NOT NULL DEFAULT 0.5,
  captions INTEGER NOT NULL DEFAULT 1,
  output_path TEXT,
  status TEXT NOT NULL DEFAULT 'draft',
  short_video_id TEXT,
  error TEXT
);
CREATE TABLE IF NOT EXISTS links (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  url TEXT NOT NULL,
  kind TEXT NOT NULL,
  in_footer INTEGER NOT NULL DEFAULT 0,
  sort INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  video_youtube_id TEXT NOT NULL,
  author TEXT NOT NULL,
  text TEXT NOT NULL,
  published_at TEXT NOT NULL,
  like_count INTEGER NOT NULL DEFAULT 0,
  is_question INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'open',
  draft_reply TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS activity_log (
  id TEXT PRIMARY KEY,
  at TEXT NOT NULL,
  action TEXT NOT NULL,
  video_id TEXT,
  before TEXT,
  after TEXT,
  auto INTEGER NOT NULL DEFAULT 0,
  reverted INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  week_start TEXT NOT NULL UNIQUE,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS competitors (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  handle TEXT NOT NULL,
  thumbnail_url TEXT,
  subscribers INTEGER NOT NULL DEFAULT 0,
  videos TEXT NOT NULL DEFAULT '[]',
  synced_at TEXT
);
CREATE TABLE IF NOT EXISTS ab_tests (
  id TEXT PRIMARY KEY,
  video_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  variants TEXT NOT NULL,
  current INTEGER NOT NULL DEFAULT 0,
  rotate_days INTEGER NOT NULL DEFAULT 3,
  status TEXT NOT NULL DEFAULT 'running',
  periods TEXT NOT NULL DEFAULT '[]',
  started_at TEXT NOT NULL,
  rotated_at TEXT NOT NULL,
  winner INTEGER
);
CREATE TABLE IF NOT EXISTS trends (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  url TEXT NOT NULL,
  source TEXT NOT NULL,
  idea_title TEXT NOT NULL,
  idea_kind TEXT NOT NULL,
  why TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  found_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`

export function openDb(dir: string): DatabaseSync {
  mkdirSync(dir, { recursive: true })
  db = new DatabaseSync(join(dir, 'secretary.db'))
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;')
  db.exec(SCHEMA)
  migrate()
  return db
}

/** Adds columns introduced after the first release. */
function migrate(): void {
  const cols = new Set((db.prepare('PRAGMA table_info(videos)').all() as { name: string }[]).map((c) => c.name))
  if (!cols.has('script')) db.exec("ALTER TABLE videos ADD COLUMN script TEXT NOT NULL DEFAULT ''")
}

export function getDb(): DatabaseSync {
  return db
}

export const now = (): string => new Date().toISOString()
export const uid = (): string => randomUUID()

type Row = Record<string, unknown>

function rowToVideo(r: Row): Video {
  return {
    id: r.id as string,
    youtubeId: (r.youtube_id as string) ?? null,
    kind: r.kind as Video['kind'],
    parentId: (r.parent_id as string) ?? null,
    title: r.title as string,
    description: r.description as string,
    tags: JSON.parse(r.tags as string),
    stage: r.stage as Video['stage'],
    privacy: r.privacy as Video['privacy'],
    publishedAt: (r.published_at as string) ?? null,
    scheduledAt: (r.scheduled_at as string) ?? null,
    durationS: (r.duration_s as number) ?? null,
    thumbnailUrl: (r.thumbnail_url as string) ?? null,
    views: r.views as number,
    likes: r.likes as number,
    commentCount: r.comment_count as number,
    filePath: (r.file_path as string) ?? null,
    transcript: r.transcript ? (JSON.parse(r.transcript as string) as TranscriptSegment[]) : null,
    transcriptStatus: r.transcript_status as Video['transcriptStatus'],
    notes: r.notes as string,
    script: (r.script as string) ?? '',
    audit: JSON.parse(r.audit as string) as AuditIssue[],
    auditScore: r.audit_score as number,
    createdAt: r.created_at as string,
    updatedAt: r.updated_at as string
  }
}

export function listVideos(): Video[] {
  const rows = db
    .prepare('SELECT * FROM videos ORDER BY COALESCE(published_at, scheduled_at, created_at) DESC')
    .all() as Row[]
  return rows.map(rowToVideo)
}

export function getVideo(id: string): Video | null {
  const r = db.prepare('SELECT * FROM videos WHERE id = ?').get(id) as Row | undefined
  return r ? rowToVideo(r) : null
}

export function getVideoByYoutubeId(youtubeId: string): Video | null {
  const r = db.prepare('SELECT * FROM videos WHERE youtube_id = ?').get(youtubeId) as Row | undefined
  return r ? rowToVideo(r) : null
}

export function getVideoByFile(filePath: string): Video | null {
  const r = db.prepare('SELECT * FROM videos WHERE file_path = ?').get(filePath) as Row | undefined
  return r ? rowToVideo(r) : null
}

export function createVideo(input: NewVideoInput & { filePath?: string | null }): Video {
  const id = uid()
  const t = now()
  db.prepare(
    `INSERT INTO videos (id, kind, parent_id, title, stage, notes, scheduled_at, file_path, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.kind,
    input.parentId ?? null,
    input.title,
    input.stage ?? 'idea',
    input.notes ?? '',
    input.scheduledAt ?? null,
    input.filePath ?? null,
    t,
    t
  )
  return getVideo(id)!
}

const PATCH_COLUMNS: Record<string, string> = {
  title: 'title',
  description: 'description',
  tags: 'tags',
  stage: 'stage',
  privacy: 'privacy',
  scheduledAt: 'scheduled_at',
  notes: 'notes',
  script: 'script',
  kind: 'kind',
  parentId: 'parent_id',
  filePath: 'file_path',
  youtubeId: 'youtube_id',
  publishedAt: 'published_at',
  thumbnailUrl: 'thumbnail_url',
  durationS: 'duration_s',
  views: 'views',
  likes: 'likes',
  commentCount: 'comment_count',
  transcript: 'transcript',
  transcriptStatus: 'transcript_status',
  audit: 'audit',
  auditScore: 'audit_score'
}

type InternalPatch = VideoPatch &
  Partial<
    Pick<
      Video,
      | 'youtubeId'
      | 'publishedAt'
      | 'thumbnailUrl'
      | 'durationS'
      | 'views'
      | 'likes'
      | 'commentCount'
      | 'transcript'
      | 'transcriptStatus'
      | 'audit'
      | 'auditScore'
    >
  >

export function updateVideo(id: string, patch: InternalPatch): Video {
  const sets: string[] = []
  const values: (string | number | null)[] = []
  for (const [key, value] of Object.entries(patch)) {
    const col = PATCH_COLUMNS[key]
    if (!col || value === undefined) continue
    sets.push(`${col} = ?`)
    if (value === null) values.push(null)
    else if (typeof value === 'object') values.push(JSON.stringify(value))
    else values.push(value as string | number)
  }
  if (sets.length) {
    sets.push('updated_at = ?')
    values.push(now(), id)
    db.prepare(`UPDATE videos SET ${sets.join(', ')} WHERE id = ?`).run(...values)
  }
  return getVideo(id)!
}

export function deleteVideo(id: string): void {
  db.prepare('DELETE FROM videos WHERE id = ? AND youtube_id IS NULL').run(id)
}

export function upsertYoutubeVideo(v: {
  youtubeId: string
  kind: Video['kind']
  title: string
  description: string
  tags: string[]
  privacy: Video['privacy']
  publishedAt: string | null
  scheduledAt: string | null
  durationS: number
  thumbnailUrl: string | null
  views: number
  likes: number
  commentCount: number
}): Video {
  const existing = getVideoByYoutubeId(v.youtubeId)
  const stage = v.scheduledAt && new Date(v.scheduledAt) > new Date() ? 'scheduled' : 'published'
  if (existing) {
    return updateVideo(existing.id, {
      title: v.title,
      description: v.description,
      tags: v.tags,
      privacy: v.privacy,
      publishedAt: v.publishedAt,
      scheduledAt: v.scheduledAt,
      durationS: v.durationS,
      thumbnailUrl: v.thumbnailUrl,
      views: v.views,
      likes: v.likes,
      commentCount: v.commentCount,
      stage,
      kind: existing.kind === 'short' || v.kind === 'short' ? 'short' : 'long'
    })
  }
  const created = createVideo({ title: v.title, kind: v.kind, stage })
  return updateVideo(created.id, { ...v })
}

// Settings -----------------------------------------------------------------

export const DEFAULT_SETTINGS: Settings = {
  recordingsFolder: null,
  weeklyGoalLong: 3,
  weeklyGoalShorts: 3,
  aiModel: 'claude-opus-5-5',
  autoApplyLowRisk: true,
  footerTemplate: '',
  whisperModelPath: null,
  notifications: true,
  blogFolder: null,
  recordingTime: '16:00',
  useCalendar: false,
  trendTopics: 'Figma, shadcn/ui, Tailwind CSS, design systems, AI coding tools (Claude Code, Cursor, Codex), UI design'
}

export function getSettings(): Settings {
  const rows = db.prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[]
  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS }
  for (const r of rows) if (r.key in DEFAULT_SETTINGS) out[r.key] = JSON.parse(r.value)
  return out as unknown as Settings
}

export function setSettings(patch: Partial<Settings>): Settings {
  const stmt = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
  for (const [k, v] of Object.entries(patch)) if (k in DEFAULT_SETTINGS && v !== undefined) stmt.run(k, JSON.stringify(v))
  return getSettings()
}

export function getKv<T>(key: string): T | null {
  const r = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined
  return r ? (JSON.parse(r.value) as T) : null
}

export function setKv(key: string, value: unknown): void {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(
    key,
    JSON.stringify(value)
  )
}

// Activity log ---------------------------------------------------------------

export function logActivity(action: string, videoId: string | null, before: unknown, after: unknown, auto = false): string {
  const id = uid()
  db.prepare('INSERT INTO activity_log (id, at, action, video_id, before, after, auto) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    id,
    now(),
    action,
    videoId,
    JSON.stringify(before ?? null),
    JSON.stringify(after ?? null),
    auto ? 1 : 0
  )
  return id
}
