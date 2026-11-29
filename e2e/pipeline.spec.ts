import { test, expect } from '@playwright/test'
import { existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch } from './helpers'
import { makeRecording, REAL_MODEL } from './fixtures'

test('recordings folder → draft → local transcript; pipeline board, calendar and Today', async () => {
  test.setTimeout(300_000)
  test.skip(!existsSync(REAL_MODEL), 'Whisper model not downloaded yet')
  const { app, page } = await launch()
  const call = <T,>(m: string, ...a: unknown[]): Promise<T> =>
    page.evaluate(([m, a]) => (window.bridge.invoke as (m: string, ...x: unknown[]) => Promise<unknown>)(m as string, ...(a as unknown[])), [m, a] as const) as Promise<T>

  await call('setSettings', { whisperModelPath: REAL_MODEL })
  const folder = mkdtempSync(join(tmpdir(), 'yts-recordings-'))
  await call('setRecordingsFolder', folder)
  makeRecording(folder, 'figma-auto-layout-tips.mp4', 'Today I will show you three Figma auto layout tips. First, use hug contents. Second, use gap instead of spacers. Third, use min and max width.')

  await page.getByTestId('nav-pipeline').click()
  await expect(page.getByTestId('col-recorded')).toContainText('figma auto layout tips', { timeout: 30_000 })
  await page.getByTestId('col-recorded').getByText('figma auto layout tips').click()
  await expect(page.getByTestId('transcript-status')).toHaveText('Transcript ready', { timeout: 180_000 })
  await expect(page.getByTestId('transcript')).toContainText(/auto layout/i)

  // Idea → board → drag to Scripted → schedule → calendar
  await page.getByTestId('nav-pipeline').click()
  await page.getByTestId('new-idea').fill('Is Figma Make good for real projects?')
  await page.getByTestId('new-idea').press('Enter')
  await expect(page.getByTestId('col-idea')).toContainText('Is Figma Make good')
  await page.getByTestId('col-idea').getByText('Is Figma Make good').dragTo(page.getByTestId('col-scripted'))
  await expect(page.getByTestId('col-scripted')).toContainText('Is Figma Make good')
  const idea = (await call<{ id: string; title: string }[]>('listVideos')).find((v) => v.title.startsWith('Is Figma Make'))!
  const when = new Date()
  when.setDate(when.getDate() + 2)
  await call('updateVideo', idea.id, { scheduledAt: when.toISOString() })
  await page.getByTestId('view-calendar').click()
  await expect(page.getByTestId('calendar')).toContainText('Is Figma Make good')
  await page.screenshot({ path: 'screens/pipeline-calendar.png' })

  // Today: goals, gaps, Claude focus
  await page.getByTestId('nav-today').click()
  await expect(page.getByTestId('gaps')).toContainText('long video')
  await expect(page.getByTestId('focus')).not.toContainText('Looking at your week', { timeout: 120_000 })
  console.log('FOCUS', await page.getByTestId('focus').innerText())
  await page.screenshot({ path: 'screens/today.png' })
  await app.close()
})
