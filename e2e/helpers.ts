import { _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/**
 * Launches the built app. By default each run gets a fresh, empty data folder.
 * Set YTS_REAL_DATA=1 to run against the real app data (signed-in Google, synced channel).
 */
export async function launch(): Promise<{ app: ElectronApplication; page: Page; dataDir: string | null }> {
  const real = process.env.YTS_REAL_DATA === '1'
  const dataDir = real ? null : mkdtempSync(join(tmpdir(), 'yts-e2e-'))
  const env: Record<string, string> = { ...(process.env as Record<string, string>), YTS_E2E: '1' }
  if (dataDir) env.YTS_USER_DATA = dataDir
  const app = await electron.launch({ args: ['out/main/index.js'], env })
  const page = await app.firstWindow()
  await page.waitForSelector('.sidebar')
  return { app, page, dataDir }
}

/** Opens the ⌘, Settings window and returns its page. */
export async function openSettings(app: ElectronApplication, page: Page): Promise<Page> {
  const existing = app.windows().find((w) => w.url().endsWith('#settings'))
  if (existing) return existing
  const [win] = await Promise.all([app.waitForEvent('window'), page.getByTestId('nav-settings').click()])
  await win.waitForSelector('.prefs')
  return win
}
