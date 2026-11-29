import { test, expect } from '@playwright/test'
import { existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch } from './helpers'
import { makeRecording, REAL_MODEL } from './fixtures'

test('recording day outlines, script + teleprompter, cross-post captions and blog post', async () => {
  test.setTimeout(600_000)
  test.skip(!existsSync(REAL_MODEL), 'Whisper model not downloaded yet')
  const { app, page } = await launch()
  page.on('dialog', (d) => d.accept())
  const call = <T,>(m: string, ...a: unknown[]): Promise<T> =>
    page.evaluate(([m, a]) => (window.bridge.invoke as (m: string, ...x: unknown[]) => Promise<unknown>)(m as string, ...(a as unknown[])), [m, a] as const) as Promise<T>
  const blogDir = mkdtempSync(join(tmpdir(), 'yts-blog-'))
  await call('setSettings', { whisperModelPath: REAL_MODEL, blogFolder: blogDir })

  // Recording day
  await call('addIdea', 'How I name Figma layers like React components', 'long')
  await call('addIdea', 'One Tailwind tip: use size-* instead of w-* h-*', 'short')
  await page.getByTestId('nav-pipeline').click()
  await page.getByTestId('plan-day-open').click()
  await page.getByTestId('plan-day-go').click()
  await expect(page.getByTestId('plan-day')).toContainText('Planned publish dates', { timeout: 300_000 })
  await page.getByTestId('plan-day').getByRole('button', { name: 'Done' }).click()
  await expect(page.getByTestId('col-scripted')).toContainText('How I name Figma layers')

  // Script tab + teleprompter
  await page.getByTestId('col-scripted').getByText('How I name Figma layers').click()
  await page.getByTestId('tab-script').click()
  await expect(page.getByTestId('script-preview')).toContainText('Outline')
  await page.getByTestId('teleprompter').click()
  await expect(page.getByTestId('prompter')).toBeVisible()
  await page.screenshot({ path: 'screens/teleprompter.png' })
  await page.keyboard.press('Escape')
  await page.getByTestId('nav-today').click()
  await expect(page.getByTestId('recording-day')).toContainText('2 videos')

  // Cross-post + blog post from a transcribed recording
  const dir = mkdtempSync(join(tmpdir(), 'yts-creator-'))
  const file = makeRecording(dir, 'auto-layout.mp4', 'Here are three Figma auto layout tips. First, use hug contents. Second, use gap instead of spacers. Third, set min and max width so cards behave like real code.')
  const v = await call<{ id: string }>('createVideo', { title: 'Three Figma auto layout tips', kind: 'long', stage: 'recorded' })
  await call('attachFile', v.id, file)
  await expect.poll(async () => (await call<{ transcriptStatus: string }>('getVideo', v.id)).transcriptStatus, { timeout: 120_000 }).toBe('done')
  await page.getByTestId('nav-pipeline').click()
  await page.getByTestId('col-recorded').getByText('Three Figma auto layout tips').click()
  await page.getByTestId('tab-share').click()
  await page.getByTestId('cross-post').click()
  await expect(page.getByTestId('cross-posts')).toContainText('LinkedIn', { timeout: 180_000 })
  await page.getByTestId('blog-post').click()
  await expect(page.getByTestId('blog-result')).toContainText('index.md', { timeout: 240_000 })
  await page.screenshot({ path: 'screens/share.png' })
  const post = readdirSync(blogDir)[0]
  const md = readFileSync(join(blogDir, post, 'index.md'), 'utf8')
  console.log('BLOG\n' + md.slice(0, 700))
  expect(md).toMatch(/^---\ntitle:/)
  expect(readdirSync(join(blogDir, post)).some((f) => f.endsWith('.jpg'))).toBe(true)
  await app.close()
})
