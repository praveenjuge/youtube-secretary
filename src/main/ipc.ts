import { dialog, ipcMain, shell, BrowserWindow } from 'electron'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import type { Api } from '@shared/api'
import type { AuthStatus } from '@shared/types'
import * as db from './db'
import * as google from './google'
import { anthropicStatus } from './ai'
import { syncChannel, cachedChannel, refreshChannel } from './channel'
import { changed } from './events'
import * as meta from './metadata'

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
