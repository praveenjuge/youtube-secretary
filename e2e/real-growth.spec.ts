import { test, expect } from '@playwright/test'
import { launch } from './helpers'

test.skip(process.env.YTS_REAL_DATA !== '1', 'needs real signed-in app data')

test('retention insights, competitor watch, keyword ideas, A/B guard', async () => {
  test.setTimeout(600_000)
  const { app, page } = await launch()
  page.on('dialog', (d) => d.accept())
  const call = <T,>(m: string, ...a: unknown[]): Promise<T> =>
    page.evaluate(([m, a]) => (window.bridge.invoke as (m: string, ...x: unknown[]) => Promise<unknown>)(m as string, ...(a as unknown[])), [m, a] as const) as Promise<T>

  // Retention on the top video
  await page.getByTestId('nav-library').click()
  await page.getByText('How I use shadcn/ui in Figma Projects', { exact: true }).first().click()
  await page.getByTestId('tab-insights').click()
  await page.getByTestId('load-retention').click()
  await expect(page.getByTestId('retention')).toContainText('Where people left', { timeout: 240_000 })
  console.log('RETENTION', (await page.getByTestId('retention').innerText()).slice(0, 700))
  await page.screenshot({ path: 'screens/insights.png' })

  // A/B guard: private videos can't be tested
  const vids = await call<{ id: string; title: string; privacy: string }[]>('listVideos')
  const priv = vids.find((v) => v.title === 'Test' && v.privacy === 'private')!
  await expect(call('startTest', priv.id, 'title', ['a', 'b'], 3)).rejects.toThrow(/public videos/)

  // Competitors
  await page.getByTestId('nav-competitors').click()
  const existing = await call<unknown[]>('listCompetitors')
  if (!existing.length) {
    await page.getByTestId('competitor-input').fill('@figma')
    await page.getByTestId('competitor-add').click()
  }
  await expect(page.getByTestId('competitors')).toContainText('Figma', { timeout: 60_000 })
  await page.getByTestId('competitor-gaps').click()
  await expect(page.getByTestId('gaps-card')).toContainText('Idea', { timeout: 240_000 })
  await page.screenshot({ path: 'screens/competitors.png' })

  // Keywords
  await page.getByTestId('nav-keywords').click()
  await page.getByTestId('keyword-input').fill('figma variables')
  await page.getByTestId('keyword-go').click()
  await expect(page.getByTestId('keyword-report')).toContainText('figma variables', { timeout: 180_000 })
  console.log('KEYWORDS', (await page.getByTestId('keyword-report').innerText()).slice(0, 500))
  await page.screenshot({ path: 'screens/keywords.png' })
  await app.close()
})
