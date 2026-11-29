export type VideoKind = 'long' | 'short'

export const STAGES = ['idea', 'scripted', 'recorded', 'editing', 'ready', 'scheduled', 'published'] as const
export type Stage = (typeof STAGES)[number]

export const STAGE_LABELS: Record<Stage, string> = {
  idea: 'Idea',
  scripted: 'Scripted',
  recorded: 'Recorded',
  editing: 'Editing',
  ready: 'Ready',
  scheduled: 'Scheduled',
  published: 'Published'
}

export type Privacy = 'public' | 'unlisted' | 'private'

export interface TranscriptSegment {
  start: number
  end: number
  text: string
}

export interface AuditIssue {
  code: 'empty_description' | 'no_chapters' | 'no_links' | 'weak_title' | 'no_tags' | 'short_title'
  label: string
  autoFixable: boolean
}

export interface Video {
  id: string
  youtubeId: string | null
  kind: VideoKind
  parentId: string | null
  title: string
  description: string
  tags: string[]
  stage: Stage
  privacy: Privacy
  publishedAt: string | null
  scheduledAt: string | null
  durationS: number | null
  thumbnailUrl: string | null
  views: number
  likes: number
  commentCount: number
  filePath: string | null
  transcript: TranscriptSegment[] | null
  transcriptStatus: 'none' | 'running' | 'done' | 'error'
  notes: string
  script: string
  audit: AuditIssue[]
  auditScore: number
  createdAt: string
  updatedAt: string
}

export type VideoPatch = Partial<
  Pick<Video, 'title' | 'description' | 'tags' | 'stage' | 'privacy' | 'scheduledAt' | 'notes' | 'script' | 'kind' | 'parentId' | 'filePath'>
>

export interface NewVideoInput {
  title: string
  kind: VideoKind
  stage?: Stage
  notes?: string
  parentId?: string | null
  scheduledAt?: string | null
}

export interface MetadataVersion {
  id: string
  videoId: string
  title: string
  description: string
  tags: string[]
  source: 'ai' | 'manual' | 'youtube'
  createdAt: string
  appliedAt: string | null
}

export interface TitleOption {
  title: string
  reason: string
}

export interface MetadataDraft {
  titles: TitleOption[]
  description: string
  chapters: { time: string; label: string }[]
  tags: string[]
  hashtags: string[]
}

export interface ThumbnailConcept {
  name: string
  imagePrompt: string
  overlayText: string
  layout: string
}

export interface Thumbnail {
  id: string
  videoId: string
  filePath: string
  overlayText: string
  prompt: string
  isActive: boolean
  createdAt: string
  uploadedAt: string | null
}

export interface ClipSuggestion {
  start: number
  end: number
  hook: string
  title: string
  reason: string
}

export interface ShortClip {
  id: string
  parentId: string
  start: number
  end: number
  title: string
  hook: string
  cropX: number
  captions: boolean
  outputPath: string | null
  status: 'draft' | 'exporting' | 'done' | 'error'
  shortVideoId: string | null
  error: string | null
}

export interface LinkItem {
  id: string
  label: string
  url: string
  kind: 'product' | 'social'
  inFooter: boolean
}

export interface CommentItem {
  id: string
  videoYoutubeId: string
  videoTitle: string
  author: string
  text: string
  publishedAt: string
  likeCount: number
  isQuestion: boolean
  status: 'open' | 'replied' | 'skipped'
  draftReply: string
}

export interface ActivityEntry {
  id: string
  at: string
  action: string
  videoId: string | null
  videoTitle: string | null
  before: unknown
  after: unknown
  auto: boolean
  reverted: boolean
}

export interface ChannelInfo {
  id: string
  title: string
  handle: string
  subscribers: number
  views: number
  videoCount: number
  thumbnailUrl: string
}

export interface Settings {
  recordingsFolder: string | null
  weeklyGoalLong: number
  weeklyGoalShorts: number
  aiModel: string
  autoApplyLowRisk: boolean
  footerTemplate: string
  whisperModelPath: string | null
  notifications: boolean
  blogFolder: string | null
  /** Preferred recording time, HH:MM local. */
  recordingTime: string
  useCalendar: boolean
  trendTopics: string
}

export interface AuthStatus {
  googleClientConfigured: boolean
  googleSignedIn: boolean
  channel: ChannelInfo | null
  anthropic: { ok: boolean; detail: string }
}

export interface WeekProgress {
  weekStart: string
  long: number
  shorts: number
  goalLong: number
  goalShorts: number
  streakWeeks: number
}

export interface TodayBrief {
  progress: WeekProgress
  toRecord: Video[]
  toEdit: Video[]
  toPublish: Video[]
  upcoming: Video[]
  openQuestions: number
  openComments: number
  focus: string | null
  gaps: string[]
}

export interface AnalyticsRow {
  youtubeId: string
  title: string
  views: number
  minutesWatched: number
  avgViewDurationS: number
  likes: number
  subscribersGained: number
}

export interface AnalyticsSummary {
  start: string
  end: string
  totals: { views: number; minutesWatched: number; subscribersGained: number }
  daily: { date: string; views: number }[]
  top: AnalyticsRow[]
}

export interface WeeklyReport {
  id: string
  weekStart: string
  body: string
  createdAt: string
}

export interface PublishInput {
  videoId: string
  privacy: Privacy
  publishAt: string | null
}

export interface ChecklistItem {
  label: string
  ok: boolean
}

export interface Job {
  id: string
  label: string
  progress: number
  status: 'running' | 'done' | 'error'
  detail: string
}

export type AppEvent =
  | { type: 'data-changed'; scope: 'videos' | 'comments' | 'settings' | 'auth' | 'reports' | 'activity' }
  | { type: 'job'; job: Job }
  | { type: 'navigate'; path: string }
  | { type: 'update'; state: UpdateState }
  | { type: 'accent'; color: string }

export interface CrossPost {
  platform: 'X' | 'LinkedIn' | 'Instagram' | 'TikTok'
  text: string
  hashtags: string[]
}

export interface CompetitorVideo {
  id: string
  title: string
  views: number
  publishedAt: string
  durationS: number
  thumbnailUrl: string | null
  /** Views divided by the channel's median: 3 means three times a normal video. */
  outlier: number
}

export interface Competitor {
  id: string
  title: string
  handle: string
  thumbnailUrl: string | null
  subscribers: number
  videos: CompetitorVideo[]
  syncedAt: string | null
}

export interface KeywordReport {
  seed: string
  suggestions: string[]
  keywords: { keyword: string; intent: string; fit: 'great' | 'good' | 'stretch'; titleIdea: string }[]
  tags: string[]
  advice: string
  createdAt: string
}

export interface RetentionReport {
  curve: { ratio: number; watch: number; relative: number }[]
  durationS: number
  summary: string
  drops: { time: string; why: string; fix: string }[]
  keep: string[]
  createdAt: string
}

export interface AbTest {
  id: string
  videoId: string
  kind: 'title' | 'thumbnail'
  /** Titles, or thumbnail ids for thumbnail tests. */
  variants: string[]
  current: number
  rotateDays: number
  status: 'running' | 'review' | 'done'
  periods: { variant: number; start: string; end: string | null }[]
  startedAt: string
  rotatedAt: string
  winner: number | null
}

export interface AbVariantResult {
  variant: number
  label: string
  views: number
  days: number
  perDay: number
}

export interface TrendItem {
  id: string
  title: string
  summary: string
  url: string
  source: string
  ideaTitle: string
  ideaKind: VideoKind
  why: string
  status: 'new' | 'used' | 'dismissed'
  foundAt: string
}

export interface RecordingSlot {
  /** Start of a free hour today, or null if none is left. */
  at: string | null
  video: Video | null
  source: 'calendar' | 'preferred'
  calendarError: string | null
  urgency: { level: 0 | 1 | 2 | 3; daysSinceUpload: number; staleTitles: string[]; message: string }
}

export interface UpdateState {
  status: 'idle' | 'checking' | 'downloading' | 'ready' | 'error'
  /** Installed version. */
  version: string
  /** Version being downloaded or ready to install. */
  available: string | null
  progress: number
  error: string | null
  checkedAt: string | null
}
