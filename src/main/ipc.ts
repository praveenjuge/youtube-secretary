import { dialog, ipcMain, shell, BrowserWindow } from 'electron'
import { existsSync, readdirSync } from 'node:fs'
import { join, extname } from 'node:path'
import { homedir } from 'node:os'
import type { Api } from '@shared/api'
import type { AuthStatus } from '@shared/types'
import * as db from './db'
import * as google from './google'
import { anthropicStatus } from './ai'
import { syncChannel, cachedChannel, refreshChannel } from './channel'
import { changed } from './events'
import * as meta from './metadata'
import * as media from './media'
import * as planner from './planner'
import * as thumbs from './thumbs'
import { checklist, publish } from './publish'
import * as shorts from './shorts'
import * as comments from './comments'
import * as report from './report'
import * as refresh from './refresh'
import * as creator from './creator'
import * as growth from './growth'
import * as insights from './insights'
import * as trends from './trends'
import { recordingSlot } from './reminders'
import { updateState, checkForUpdates } from './updater'
import { openSettings } from './windows'
import { accentColor, videoMenu } from './native'
import { app } from 'electron'

async function authStatus(): Promise<AuthStatus> {
  const signedIn = google.isSignedIn()
  return {
    googleClientConfigured: google.isClientConfigured(),
    googleSignedIn: signedIn,
    channel: signedIn ? cachedChannel() : null,
    anthropic: await anthropicStatus()
  }
}

/** Finds a Google client JSON in ~/Downloads so the user doesn't have to hunt for it. */
function findClientJson(): string | null {
  const dir = join(homedir(), 'Downloads')
  if (!existsSync(dir)) return null
  const f = readdirSync(dir).find((n) => n.startsWith('client_secret_') && n.endsWith('.json'))
  return f ? join(dir, f) : null
}

const isTest = process.env.YTS_E2E === '1'

const handlers: Api = {
  authStatus,
  async importGoogleClient(path) {
    const file =
      path ??
      (await dialog
        .showOpenDialog({ properties: ['openFile'], filters: [{ name: 'Google client JSON', extensions: ['json'] }], defaultPath: findClientJson() ?? undefined })
        .then((r) => r.filePaths[0]))
    if (file) google.importClientJson(file)
    changed('auth')
    return authStatus()
  },
  async signIn() {
    await google.signIn()
    await refreshChannel()
    changed('auth')
    void syncChannel().catch(() => undefined)
    return authStatus()
  },
  async signOut() {
    google.signOut()
    changed('auth')
    return authStatus()
  },
  async getSettings() {
    return db.getSettings()
  },
  async setSettings(patch) {
    const s = db.setSettings(patch)
    changed('settings')
    return s
  },
  async pickFolder() {
    if (isTest) return null
    const r = await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'] })
    return r.filePaths[0] ?? null
  },
  async pickFile(filters) {
    if (isTest) return null
    const r = await dialog.showOpenDialog({ properties: ['openFile'], filters })
    return r.filePaths[0] ?? null
  },
  async getChannel() {
    return cachedChannel()
  },
  syncChannel,
  async listVideos() {
    return db.listVideos()
  },
  async getVideo(id) {
    return db.getVideo(id)
  },
  async createVideo(input) {
    const v = db.createVideo(input)
    changed('videos')
    return v
  },
  async updateVideo(id, patch) {
    const v = db.updateVideo(id, patch)
    changed('videos')
    return v
  },
  async deleteVideo(id) {
    db.deleteVideo(id)
    changed('videos')
  },
  async openExternal(url) {
    if (/^https:\/\//.test(url)) await shell.openExternal(url)
  },
  async revealFile(path) {
    shell.showItemInFolder(path)
  },

  async listLinks() {
    return meta.listLinks()
  },
  async saveLink(link) {
    return meta.saveLink(link)
  },
  async deleteLink(id) {
    return meta.deleteLink(id)
  },
  async getVoiceProfile() {
    return meta.getVoiceProfile()
  },
  buildVoiceProfile: meta.buildVoiceProfile,
  async getTranscript(videoId) {
    const v = db.getVideo(videoId)
    return v ? meta.ensureTranscript(v) : null
  },
  draftMetadata: meta.draftMetadata,
  async latestMetadataDraft(videoId) {
    return meta.latestDraft(videoId, 'metadata')
  },
  async composeDescription(body, chapters, hashtags) {
    return meta.composeDescription(body, chapters, hashtags)
  },
  async listVersions(videoId) {
    return meta.listVersions(videoId)
  },
  async saveVersion(videoId, data) {
    return meta.saveVersion(videoId, data, 'manual')
  },
  async applyVersion(versionId) {
    return meta.applyVersion(versionId)
  },

  async toolStatus() {
    const has = (n: 'ffmpeg' | 'whisper-cli'): boolean => {
      try {
        media.bin(n)
        return true
      } catch {
        return false
      }
    }
    return { ffmpeg: has('ffmpeg'), whisper: has('whisper-cli'), model: media.modelPath() }
  },
  downloadWhisperModel: media.downloadModel,
  async setRecordingsFolder(path) {
    if (path && !existsSync(path)) throw new Error('That folder does not exist.')
    db.setSettings({ recordingsFolder: path })
    media.startWatcher()
    changed('settings')
    return { found: path ? media.scanFolder(path) : 0 }
  },
  async attachFile(videoId, path) {
    if (!existsSync(path) || !media.VIDEO_EXT.has(extname(path).toLowerCase())) throw new Error('Pick a video file (mp4, mov, m4v, webm, mkv).')
    const durationS = await media.probeDuration(path).catch(() => null)
    const v = db.updateVideo(videoId, { filePath: path, durationS, transcript: null, transcriptStatus: 'none' })
    changed('videos')
    if (media.modelPath()) void media.transcribe(videoId).catch(() => undefined)
    return v
  },
  transcribe: media.transcribe,
  async todayBrief() {
    return planner.todayBrief()
  },
  async weekProgress() {
    return planner.weekProgress()
  },
  generateFocus: planner.generateFocus,
  suggestIdeas: planner.suggestIdeas,
  async addIdea(title, kind, notes) {
    return planner.addIdea(title, kind, notes)
  },

  thumbnailConcepts: thumbs.thumbnailConcepts,
  async latestThumbnailConcepts(videoId) {
    return thumbs.latestConcepts(videoId)
  },
  async listThumbnails(videoId) {
    return thumbs.listThumbnails(videoId)
  },
  async addThumbnail(videoId, path, meta) {
    const file =
      path ?? (isTest ? null : (await dialog.showOpenDialog({ properties: ['openFile'], filters: [{ name: 'Image', extensions: ['png', 'jpg', 'jpeg', 'webp'] }] })).filePaths[0])
    return file ? thumbs.addThumbnail(videoId, file, meta) : thumbs.listThumbnails(videoId)
  },
  async setActiveThumbnail(id) {
    return thumbs.setActiveThumbnail(id)
  },
  async deleteThumbnail(id) {
    return thumbs.deleteThumbnail(id)
  },
  pushThumbnail: thumbs.pushThumbnail,
  async recentThumbnails() {
    return db
      .listVideos()
      .filter((v) => v.youtubeId && v.privacy === 'public' && v.kind === 'long' && v.thumbnailUrl)
      .slice(0, 8)
      .map((v) => ({ title: v.title, url: v.thumbnailUrl! }))
  },
  checklist,
  publish,

  suggestClips: shorts.suggestClips,
  async latestClipSuggestions(parentId) {
    return shorts.latestClipSuggestions(parentId)
  },
  async listClips(parentId) {
    return shorts.listClips(parentId)
  },
  async saveClip(clip) {
    return shorts.saveClip(clip)
  },
  async deleteClip(id) {
    return shorts.deleteClip(id)
  },
  exportClip: shorts.exportClip,

  async listComments(status) {
    return comments.listComments(status)
  },
  syncComments: comments.syncComments,
  draftReply: comments.draftReply,
  async saveDraftReply(id, text) {
    comments.saveDraftReply(id, text)
  },
  sendReply: comments.sendReply,
  async skipComment(id, skip) {
    comments.skipComment(id, skip)
  },
  async analytics(days, refreshData) {
    return refreshData || !report.cachedAnalytics(days) ? report.analytics(days) : report.cachedAnalytics(days)
  },
  async listReports() {
    return report.listReports()
  },
  async weeklyReport(force) {
    return report.weeklyReport(force)
  },
  async refreshQueue() {
    return refresh.refreshQueue()
  },
  async lowRiskFix(videoId) {
    return refresh.lowRiskFix(videoId)
  },
  fixNext: refresh.fixNext,
  async listActivity() {
    return refresh.listActivity()
  },
  undoActivity: refresh.undoActivity,
  async sidebarCounts() {
    const one = (sql: string): number => (db.getDb().prepare(sql).get() as { n: number }).n
    return {
      comments: one("SELECT COUNT(*) n FROM comments WHERE status = 'open'"),
      ideas: one("SELECT COUNT(*) n FROM videos WHERE youtube_id IS NULL AND stage IN ('idea','scripted')"),
      refresh: refresh.refreshQueue().filter((v) => v.audit.some((i) => i.autoFixable)).length,
      trends: one("SELECT COUNT(*) n FROM trends WHERE status = 'new'")
    }
  },

  writeScript: creator.writeScript,
  planRecordingDay: creator.planRecordingDay,
  async recordingDay() {
    return creator.recordingDay()
  },
  crossPost: creator.crossPost,
  async latestCrossPosts(videoId) {
    return creator.latestCrossPosts(videoId)
  },
  blogPost: creator.blogPost,

  async listCompetitors() {
    return growth.listCompetitors()
  },
  addCompetitor: growth.addCompetitor,
  async removeCompetitor(id) {
    return growth.removeCompetitor(id)
  },
  async syncCompetitors() {
    await growth.syncAllCompetitors()
    return growth.listCompetitors()
  },
  competitorGaps: growth.competitorGaps,
  async cachedCompetitorGaps() {
    return growth.cachedGaps()
  },
  keywordIdeas: growth.keywordIdeas,
  async lastKeywords(videoId) {
    return growth.lastKeywords(videoId)
  },
  retention: insights.retention,
  async cachedRetention(videoId) {
    return insights.cachedRetention(videoId)
  },
  async listTests() {
    return insights.listTests()
  },
  startTest: insights.startTest,
  testResults: insights.testResults,
  finishTest: insights.finishTest,

  async listTrends(status) {
    return trends.listTrends(status)
  },
  scanTrends: trends.scanTrends,
  async dismissTrend(id) {
    trends.setTrendStatus(id, 'dismissed')
  },
  async trendToIdea(id) {
    trends.trendToIdea(id)
  },
  recordingSlot,

  async appInfo() {
    return { version: app.getVersion(), packaged: app.isPackaged, dataFolder: app.getPath('userData') }
  },
  async updateState() {
    return updateState()
  },
  checkForUpdates,
  async openSettings() {
    openSettings()
  },
  async revealDataFolder() {
    void shell.openPath(app.getPath('userData'))
  },
  async accentColor() {
    return accentColor()
  },
  async videoMenu(videoId) {
    videoMenu(videoId, BrowserWindow.getFocusedWindow())
  }
}

export function registerIpc(): void {
  ipcMain.handle('api', async (_e, method: keyof Api, ...args: unknown[]) => {
    const fn = handlers[method] as (...a: unknown[]) => Promise<unknown>
    if (typeof fn !== 'function') throw new Error(`Unknown method ${String(method)}`)
    return fn(...args)
  })
}

export function focusMain(): BrowserWindow | undefined {
  const w = BrowserWindow.getAllWindows()[0]
  w?.show()
  w?.focus()
  return w
}
