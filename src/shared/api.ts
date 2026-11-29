import type {
  AuthStatus,
  Settings,
  Video,
  VideoPatch,
  NewVideoInput,
  ChannelInfo,
  AppEvent,
  LinkItem,
  MetadataDraft,
  MetadataVersion,
  TranscriptSegment,
  TodayBrief,
  WeekProgress,
  Thumbnail,
  ThumbnailConcept,
  ChecklistItem,
  PublishInput,
  ClipSuggestion,
  ShortClip,
  CommentItem,
  AnalyticsSummary,
  WeeklyReport,
  ActivityEntry,
  CrossPost,
  Competitor,
  KeywordReport,
  RetentionReport,
  AbTest,
  AbVariantResult,
  TrendItem,
  RecordingSlot,
  UpdateState
} from './types'

export interface CompetitorGaps {
  summary: string
  ideas: { title: string; kind: 'long' | 'short'; why: string }[]
}

export interface ToolStatus {
  ffmpeg: boolean
  whisper: boolean
  model: string | null
}

export interface IdeaSuggestion {
  title: string
  kind: 'long' | 'short'
  why: string
}

export interface VoiceProfile {
  summary: string
  titlePatterns: string[]
  whatWorks: string[]
  dos: string[]
  donts: string[]
  audience: string
}

/** Every method here is an IPC handler in the main process (src/main/ipc.ts). */
export interface Api {
  // Auth + settings
  authStatus(): Promise<AuthStatus>
  importGoogleClient(path?: string): Promise<AuthStatus>
  signIn(): Promise<AuthStatus>
  signOut(): Promise<AuthStatus>
  getSettings(): Promise<Settings>
  setSettings(patch: Partial<Settings>): Promise<Settings>
  pickFolder(): Promise<string | null>
  pickFile(filters: { name: string; extensions: string[] }[]): Promise<string | null>

  // Channel + videos
  getChannel(): Promise<ChannelInfo | null>
  syncChannel(): Promise<{ imported: number }>
  listVideos(): Promise<Video[]>
  getVideo(id: string): Promise<Video | null>
  createVideo(input: NewVideoInput): Promise<Video>
  updateVideo(id: string, patch: VideoPatch): Promise<Video>
  deleteVideo(id: string): Promise<void>
  openExternal(url: string): Promise<void>
  revealFile(path: string): Promise<void>

  // Metadata studio
  listLinks(): Promise<LinkItem[]>
  saveLink(link: Omit<LinkItem, 'id'> & { id?: string }): Promise<LinkItem[]>
  deleteLink(id: string): Promise<LinkItem[]>
  getVoiceProfile(): Promise<VoiceProfile | null>
  buildVoiceProfile(): Promise<VoiceProfile>
  getTranscript(videoId: string): Promise<TranscriptSegment[] | null>
  draftMetadata(videoId: string): Promise<MetadataDraft>
  latestMetadataDraft(videoId: string): Promise<MetadataDraft | null>
  composeDescription(body: string, chapters: MetadataDraft['chapters'], hashtags: string[]): Promise<string>
  listVersions(videoId: string): Promise<MetadataVersion[]>
  saveVersion(videoId: string, data: { title: string; description: string; tags: string[] }): Promise<MetadataVersion>
  applyVersion(versionId: string): Promise<Video>

  // Recordings, pipeline, Today
  toolStatus(): Promise<ToolStatus>
  downloadWhisperModel(): Promise<string>
  setRecordingsFolder(path: string | null): Promise<{ found: number }>
  attachFile(videoId: string, path: string): Promise<Video>
  transcribe(videoId: string): Promise<TranscriptSegment[]>
  todayBrief(): Promise<TodayBrief>
  weekProgress(): Promise<WeekProgress>
  generateFocus(): Promise<string>
  suggestIdeas(): Promise<IdeaSuggestion[]>
  addIdea(title: string, kind: 'long' | 'short', notes?: string): Promise<Video>

  // Thumbnails + publishing
  thumbnailConcepts(videoId: string): Promise<ThumbnailConcept[]>
  latestThumbnailConcepts(videoId: string): Promise<ThumbnailConcept[] | null>
  listThumbnails(videoId: string): Promise<Thumbnail[]>
  addThumbnail(videoId: string, path?: string, meta?: { overlayText?: string; prompt?: string }): Promise<Thumbnail[]>
  setActiveThumbnail(thumbId: string): Promise<Thumbnail[]>
  deleteThumbnail(thumbId: string): Promise<Thumbnail[]>
  pushThumbnail(videoId: string): Promise<void>
  recentThumbnails(): Promise<{ title: string; url: string }[]>
  checklist(videoId: string): Promise<ChecklistItem[]>
  publish(input: PublishInput): Promise<{ video: Video; warning: string | null }>

  // Shorts workshop
  suggestClips(parentId: string): Promise<ClipSuggestion[]>
  latestClipSuggestions(parentId: string): Promise<ClipSuggestion[] | null>
  listClips(parentId: string): Promise<ShortClip[]>
  saveClip(clip: Pick<ShortClip, 'parentId' | 'start' | 'end' | 'title' | 'hook'> & Partial<Pick<ShortClip, 'id' | 'cropX' | 'captions'>>): Promise<ShortClip[]>
  deleteClip(id: string): Promise<ShortClip[]>
  exportClip(id: string): Promise<ShortClip>

  // Secretary layer
  listComments(status?: CommentItem['status'] | 'all'): Promise<CommentItem[]>
  syncComments(): Promise<{ open: number; newQuestions: number }>
  draftReply(commentId: string): Promise<string>
  saveDraftReply(commentId: string, text: string): Promise<void>
  sendReply(commentId: string, text: string): Promise<void>
  skipComment(commentId: string, skip?: boolean): Promise<void>
  analytics(days: number, refresh?: boolean): Promise<AnalyticsSummary | null>
  listReports(): Promise<WeeklyReport[]>
  weeklyReport(force?: boolean): Promise<WeeklyReport>
  refreshQueue(): Promise<Video[]>
  lowRiskFix(videoId: string): Promise<{ applied: boolean; changes: string[] }>
  fixNext(count: number): Promise<{ fixed: number; skipped: number }>
  listActivity(): Promise<ActivityEntry[]>
  undoActivity(id: string): Promise<void>
  sidebarCounts(): Promise<{ comments: number; ideas: number; refresh: number; trends: number }>

  // Creator tools
  writeScript(videoId: string, mode: 'outline' | 'script'): Promise<Video>
  planRecordingDay(ids: string[], recordOn: string): Promise<{ planned: { id: string; title: string; publishAt: string }[] }>
  recordingDay(): Promise<{ date: string; ids: string[] } | null>
  crossPost(videoId: string): Promise<CrossPost[]>
  latestCrossPosts(videoId: string): Promise<CrossPost[] | null>
  blogPost(videoId: string): Promise<{ folder: string; file: string }>

  // Growth
  listCompetitors(): Promise<Competitor[]>
  addCompetitor(input: string): Promise<Competitor[]>
  removeCompetitor(id: string): Promise<Competitor[]>
  syncCompetitors(): Promise<Competitor[]>
  competitorGaps(): Promise<CompetitorGaps>
  cachedCompetitorGaps(): Promise<CompetitorGaps | null>
  keywordIdeas(seed: string, videoId?: string): Promise<KeywordReport>
  lastKeywords(videoId?: string): Promise<KeywordReport | null>
  retention(videoId: string): Promise<RetentionReport>
  cachedRetention(videoId: string): Promise<RetentionReport | null>
  listTests(): Promise<AbTest[]>
  startTest(videoId: string, kind: AbTest['kind'], variants: string[], rotateDays: number): Promise<AbTest>
  testResults(id: string): Promise<AbVariantResult[]>
  finishTest(id: string, winner: number): Promise<AbTest>

  // Trend radar + reminders
  listTrends(status?: TrendItem['status'] | 'all'): Promise<TrendItem[]>
  scanTrends(): Promise<TrendItem[]>
  dismissTrend(id: string): Promise<void>
  trendToIdea(id: string): Promise<void>
  recordingSlot(): Promise<RecordingSlot | null>

  // App
  appInfo(): Promise<{ version: string; packaged: boolean; dataFolder: string }>
  updateState(): Promise<UpdateState>
  checkForUpdates(): Promise<UpdateState>
  openSettings(): Promise<void>
  revealDataFolder(): Promise<void>
  accentColor(): Promise<string>
  videoMenu(videoId: string): Promise<void>
}

export type ApiMethod = keyof Api

export interface Bridge {
  invoke<K extends ApiMethod>(method: K, ...args: Parameters<Api[K]>): ReturnType<Api[K]>
  onEvent(cb: (e: AppEvent) => void): () => void
  fileUrl(path: string): string
  /** Absolute path of a file dropped onto the window. */
  pathForFile(file: File): string
}
