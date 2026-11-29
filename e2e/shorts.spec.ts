import { test, expect } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch } from './helpers'
import { makeRecording, REAL_MODEL } from './fixtures'

test('Claude finds Short moments, ffmpeg exports 9:16 with captions, Short lands in pipeline', async () => {
  test.setTimeout(400_000)
  test.skip(!existsSync(REAL_MODEL), 'Whisper model not downloaded yet')
  const { app, page } = await launch()
  const call = <T,>(m: string, ...a: unknown[]): Promise<T> =>
    page.evaluate(([m, a]) => (window.bridge.invoke as (m: string, ...x: unknown[]) => Promise<unknown>)(m as string, ...(a as unknown[])), [m, a] as const) as Promise<T>
  await call('setSettings', { whisperModelPath: REAL_MODEL })

  const dir = mkdtempSync(join(tmpdir(), 'yts-shorts-'))
  const file = makeRecording(
    dir,
    'shadcn-figma-workflow.mp4',
    'Welcome back. Today I want to show you how I set up shadcn in Figma. ' +
      'Here is the biggest tip. Always use variables for your colors, never hard code hex values, because when you switch to dark mode everything just works. ' +
      'Second tip. Use auto layout on every component so it resizes like real code. ' +
      'Third, name your layers like your React components, so handoff to developers is painless. ' +
      'That is it. If this helped, check out my Niram plugin which does all of this for you.'
  )
  const v = await call<{ id: string }>('createVideo', { title: 'How I set up shadcn in Figma', kind: 'long', stage: 'recorded' })
  await call('attachFile', v.id, file)
  await call('transcribe', v.id).catch(() => undefined) // attachFile already started it; wait for whichever finishes
  await expect.poll(async () => (await call<{ transcriptStatus: string }>('getVideo', v.id)).transcriptStatus, { timeout: 120_000 }).toBe('done')

  await page.getByTestId('nav-pipeline').click()
  await page.getByTestId('col-recorded').getByText('How I set up shadcn in Figma').click()
  await page.getByTestId('tab-shorts').click()
  await page.getByTestId('suggest-clips').click()
  await expect(page.getByTestId('clip-ideas')).toBeVisible({ timeout: 240_000 })
  await page.getByTestId('clip-ideas').getByRole('button', { name: 'Use' }).first().click()
  await expect(page.getByTestId('clip')).toHaveCount(1)
  await page.getByTestId('export-clip').click()
  await expect(page.getByTestId('open-short')).toBeVisible({ timeout: 120_000 })
  await page.screenshot({ path: 'screens/shorts.png' })

  const [clip] = await call<{ outputPath: string; shortVideoId: string }[]>('listClips', v.id)
  const dims = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0:s=x', clip.outputPath]).toString().trim()
  expect(dims).toBe('1080x1920')
  execFileSync('ffmpeg', ['-y', '-ss', '1.5', '-i', clip.outputPath, '-frames:v', '1', 'screens/short-frame.png'], { stdio: 'ignore' })
  const short = await call<{ kind: string; parentId: string; stage: string }>('getVideo', clip.shortVideoId)
  expect(short).toMatchObject({ kind: 'short', parentId: v.id, stage: 'ready' })
  await page.getByTestId('open-short').click()
  await expect(page.getByTestId('checklist')).toBeVisible()
  await app.close()
})
