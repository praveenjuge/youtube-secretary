import { test, expect } from '@playwright/test'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { launch, openSettings } from './helpers'

test('app shell, Anthropic connection and Google client import', async () => {
  const { app, page } = await launch()
  const settings = await openSettings(app, page)
  await settings.getByTestId('pane-accounts').click()
  await expect(settings.getByTestId('anthropic-card')).toContainText('Connected', { timeout: 30_000 })
  await expect(page.getByTestId('setup')).toContainText('Finish setting up')

  const downloads = join(homedir(), 'Downloads')
  const json = existsSync(downloads) && readdirSync(downloads).find((f) => f.startsWith('client_secret_') && f.endsWith('.json'))
  test.skip(!json, 'No Google client JSON in ~/Downloads')
  const status = await page.evaluate((p) => window.bridge.invoke('importGoogleClient', p), join(downloads, json as string))
  expect(status.googleClientConfigured).toBe(true)
  await expect(settings.getByTestId('google-card')).toContainText('Added')
  await settings.screenshot({ path: 'screens/settings-accounts.png' })
  await settings.getByTestId('pane-general').click()
  await settings.screenshot({ path: 'screens/settings-general.png' })
  await settings.getByTestId('pane-updates').click()
  await expect(settings.getByTestId('updates')).toContainText('YouTube Secretary')

  await page.getByTestId('nav-library').click()
  await expect(page.locator('.content')).toContainText('No videos yet')
  await app.close()
})
