import { test, expect } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch } from './helpers'
import { makeRecording } from './fixtures'

// Uploads a short PRIVATE test video to the real channel.
test.skip(process.env.YTS_REAL_DATA !== '1' || process.env.YTS_ALLOW_UPLOAD !== '1', 'needs real data and YTS_ALLOW_UPLOAD=1')

test('thumbnail concepts, image versions, checklist and private upload', async () => {
  test.setTimeout(600_000)
  const { app, page } = await launch()
  page.on('dialog', (d) => d.accept())
  const call = <T,>(m: string, ...a: unknown[]): Promise<T> =>
    page.evaluate(([m, a]) => (window.bridge.invoke as (m: string, ...x: unknown[]) => Promise<unknown>)(m as string, ...(a as unknown[])), [m, a] as const) as Promise<T>

  const dir = mkdtempSync(join(tmpdir(), 'yts-pub-'))
  const file = makeRecording(dir, 'upload-test.mp4', 'This is a private upload test from YouTube Secretary. It is safe to delete.')
  const img = join(dir, 'thumb.png')
  execFileSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'testsrc2=size=1600x900', '-frames:v', '1', img], { stdio: 'ignore' })

  const v = await call<{ id: string }>('createVideo', { title: 'YouTube Secretary upload test (private, safe to delete)', kind: 'long', stage: 'ready' })
  await call('attachFile', v.id, file)
  await call('saveVersion', v.id, { title: 'YouTube Secretary upload test (private, safe to delete)', description: 'Private test upload made by my YouTube Secretary app to check uploads work. Safe to delete.\n\nWebsite: https://praveenjuge.com', tags: ['test'] })

  await page.getByTestId('nav-pipeline').click()
  await page.getByTestId('col-ready').getByText('YouTube Secretary upload test').click()
  await page.getByTestId('tab-thumbnails').click()
  await page.getByTestId('thumb-concepts').click()
  await expect(page.getByTestId('concepts')).toContainText('Copy prompt', { timeout: 240_000 })
  const thumbs = await call<{ id: string; isActive: boolean }[]>('addThumbnail', v.id, img, { overlayText: 'TEST' })
  expect(thumbs[0].isActive).toBe(true)
  await expect(page.getByTestId('thumb-preview')).toBeVisible()
  await page.screenshot({ path: 'screens/thumbnails.png' })

  await page.getByTestId('tab-publish').click()
  await expect(page.getByTestId('checklist')).toContainText('Video file attached')
  await expect(page.getByTestId('checklist')).toContainText('Thumbnail picked')
  await page.getByTestId('privacy').selectOption('private')
  await page.getByTestId('publish').click()
  await expect(page.getByTestId('publish-notice')).toBeVisible({ timeout: 400_000 })
  console.log('NOTICE', await page.getByTestId('publish-notice').innerText())
  const after = await call<{ youtubeId: string; privacy: string; stage: string }>('getVideo', v.id)
  console.log('UPLOADED', JSON.stringify(after.youtubeId), after.privacy, after.stage)
  expect(after.youtubeId).toBeTruthy()
  await page.screenshot({ path: 'screens/publish.png' })
  await app.close()
})
