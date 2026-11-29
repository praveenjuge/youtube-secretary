import { test, expect } from '@playwright/test'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { launch } from './helpers'

test('app shell, Anthropic connection and Google client import', async () => {
  const { app, page } = await launch()
  await page.getByTestId('nav-settings').click()
  await expect(page.getByTestId('anthropic-card')).toContainText('Connected', { timeout: 30_000 })

  const downloads = join(homedir(), 'Downloads')
  const json = existsSync(downloads) && readdirSync(downloads).find((f) => f.startsWith('client_secret_') && f.endsWith('.json'))
  test.skip(!json, 'No Google client JSON in ~/Downloads')
  const status = await page.evaluate((p) => window.bridge.invoke('importGoogleClient', p), join(downloads, json as string))
  expect(status.googleClientConfigured).toBe(true)
  await expect(page.getByTestId('google-card')).toContainText('Added')

  await page.getByTestId('nav-library').click()
  await expect(page.locator('.content')).toContainText('No videos yet')
  await app.close()
})
