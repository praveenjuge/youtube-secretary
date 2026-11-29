import { test, expect } from '@playwright/test'
import { launch, openSettings } from './helpers'

test.skip(process.env.YTS_REAL_DATA !== '1', 'needs real signed-in app data')

test('voice profile, Claude metadata draft, and apply/restore on a private video', async () => {
  test.setTimeout(600_000)
  const { app, page } = await launch()
  const call = <T,>(m: string, ...a: unknown[]): Promise<T> =>
    page.evaluate(([m, a]) => (window.bridge.invoke as (m: string, ...x: unknown[]) => Promise<unknown>)(m as string, ...(a as unknown[])), [m, a] as const) as Promise<T>

  await call('syncChannel')
  const links = await call<{ label: string }[]>('listLinks')
  console.log('links', links.map((l) => l.label).join(', '))
  expect(links.length).toBeGreaterThan(0)

  // Voice profile through the UI
  const settings = await openSettings(app, page)
  await settings.getByTestId('pane-writing').click()
  await settings.getByTestId('build-voice').click()
  await expect(settings.getByTestId('voice')).toContainText('Title patterns', { timeout: 240_000 })

  // Draft metadata for the most recent public long video
  const videos = await call<{ id: string; title: string; youtubeId: string; privacy: string; kind: string; publishedAt: string }[]>('listVideos')
  const latest = videos.filter((v) => v.youtubeId && v.privacy === 'public' && v.kind === 'long')[0]
  console.log('drafting for', latest.title)
  await page.getByTestId('nav-library').click()
  await page.getByText(latest.title, { exact: true }).first().click()
  await page.getByTestId('tab-metadata').click()
  await page.getByTestId('generate-metadata').click()
  await expect(page.getByTestId('title-options')).toBeVisible({ timeout: 300_000 })
  const desc = await page.getByTestId('meta-description').inputValue()
  console.log('---- draft description ----\n' + desc + '\n---------------------------')
  expect(desc.length).toBeGreaterThan(80)
  await page.screenshot({ path: 'screens/metadata-tab.png' })
  await page.getByTestId('save-version').click()
  await expect(page.getByTestId('apply-version')).toBeVisible()

  // Apply + restore on the private "Test" video only
  const test_ = videos.find((v) => v.title === 'Test' && v.privacy === 'private')
  test.skip(!test_, 'no private Test video')
  const versions = await call<{ id: string; source: string; title: string; description: string; tags: string[] }[]>('listVersions', test_!.id)
  const original = versions.find((v) => v.source === 'youtube')!
  const ver = await call<{ id: string }>('saveVersion', test_!.id, { title: 'Test (YouTube Secretary check)', description: 'Temporary edit from YouTube Secretary. Will be restored.', tags: ['test'] })
  const after = await call<{ title: string }>('applyVersion', ver.id)
  expect(after.title).toBe('Test (YouTube Secretary check)')
  const restoreVer = await call<{ id: string }>('saveVersion', test_!.id, { title: original.title, description: original.description, tags: original.tags })
  const restored = await call<{ title: string }>('applyVersion', restoreVer.id)
  expect(restored.title).toBe('Test')
  await app.close()
})
