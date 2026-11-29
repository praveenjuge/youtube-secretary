import { test, expect } from '@playwright/test'
import { launch } from './helpers'

// Runs against the real, signed-in app data: YTS_REAL_DATA=1 bunx playwright test e2e/real-channel.spec.ts
test.skip(process.env.YTS_REAL_DATA !== '1', 'needs real signed-in app data')

test('syncs the whole channel and audits it', async () => {
  test.setTimeout(300_000)
  const { app, page } = await launch()
  await page.getByTestId('nav-library').click()
  await page.getByTestId('sync').click()
  await expect(page.getByTestId('sync')).toHaveText('Sync from YouTube', { timeout: 240_000 })
  const videos = await page.evaluate(() => window.bridge.invoke('listVideos'))
  const onYoutube = videos.filter((v) => v.youtubeId)
  console.log('videos', onYoutube.length, 'shorts', onYoutube.filter((v) => v.kind === 'short').length,
    'withIssues', onYoutube.filter((v) => v.audit.length).length)
  expect(onYoutube.length).toBeGreaterThanOrEqual(232)
  expect(onYoutube.filter((v) => v.kind === 'short').length).toBeGreaterThanOrEqual(4)
  await expect(page.getByTestId('video-table')).toContainText('How I use shadcn/ui in Figma Projects')
  await page.getByText('How I use shadcn/ui in Figma Projects').first().click()
  await expect(page.getByTestId('video-stats')).toContainText('views')
  await page.screenshot({ path: 'test-results/library-detail.png' })
  await app.close()
})
