import { test, expect } from '@playwright/test'
import { launch } from './helpers'

test.skip(process.env.YTS_REAL_DATA !== '1', 'needs real signed-in app data')

test('comments, analytics, weekly report, refresh queue and undo', async () => {
  test.setTimeout(600_000)
  const { app, page } = await launch()
  page.on('dialog', (d) => d.accept())
  const call = <T,>(m: string, ...a: unknown[]): Promise<T> =>
    page.evaluate(([m, a]) => (window.bridge.invoke as (m: string, ...x: unknown[]) => Promise<unknown>)(m as string, ...(a as unknown[])), [m, a] as const) as Promise<T>

  // Comments: sync and draft a reply (never posted in tests)
  await page.getByTestId('nav-comments').click()
  await page.getByTestId('sync-comments').click()
  await expect(page.getByTestId('sync-comments')).toHaveText('Check for new comments', { timeout: 60_000 })
  const open = await call<{ id: string; text: string }[]>('listComments', 'open')
  console.log('OPEN COMMENTS', open.length, open.slice(0, 3).map((c) => c.text.slice(0, 60)))
  if (open.length) {
    await page.getByTestId('comment').first().getByTestId('draft-reply').click()
    await expect(page.getByTestId('comment').first().getByTestId('reply-box')).not.toHaveValue('', { timeout: 120_000 })
    console.log('DRAFT', await page.getByTestId('comment').first().getByTestId('reply-box').inputValue())
  }

  // Analytics + weekly report
  await page.getByTestId('nav-analytics').click()
  await expect(page.getByTestId('analytics-totals')).toContainText('Views', { timeout: 60_000 })
  await page.getByTestId('weekly-report').click()
  await expect(page.getByTestId('reports')).toContainText(/\w+/, { timeout: 240_000 })
  console.log('REPORT', (await page.getByTestId('reports').innerText()).slice(0, 900))
  await page.screenshot({ path: 'screens/analytics.png' })

  // Refresh: save-for-review mode so no public video changes
  await call('setSettings', { autoApplyLowRisk: false })
  await page.getByTestId('nav-refresh').click()
  const queue = await call<{ id: string; title: string; audit: { autoFixable: boolean }[] }[]>('refreshQueue')
  console.log('QUEUE', queue.length, 'top:', queue.slice(0, 3).map((q) => q.title))
  const target = queue.find((q) => q.audit.some((i) => i.autoFixable))!
  const res = await call<{ applied: boolean; changes: string[] }>('lowRiskFix', target.id)
  console.log('FIX', target.title, JSON.stringify(res))
  expect(res.applied).toBe(false)
  const versions = await call<{ source: string; appliedAt: string | null; description: string }[]>('listVersions', target.id)
  expect(versions[0].source).toBe('ai')
  expect(versions[0].appliedAt).toBeNull()
  console.log('PROPOSED DESCRIPTION\n' + versions[0].description)
  await call('setSettings', { autoApplyLowRisk: true })
  await page.screenshot({ path: 'screens/refresh.png' })

  // Undo on the private Test video's metadata change
  const acts = await call<{ id: string; action: string; reverted: boolean; videoTitle: string; before: { title?: string } }[]>('listActivity')
  const undoable = acts.find((a) => a.action.includes('metadata') && !a.reverted && a.videoTitle?.startsWith('Test') && a.before?.title === 'Test')
  expect(undoable).toBeTruthy()
  await call('undoActivity', undoable!.id)
  const vids = await call<{ title: string; privacy: string }[]>('listVideos')
  expect(vids.some((v) => v.title === 'Test' && v.privacy === 'private')).toBe(true)
  await page.getByTestId('nav-activity').click()
  await expect(page.getByTestId('activity')).toContainText('Undid a metadata change')
  await page.screenshot({ path: 'screens/activity.png' })
  await app.close()
})
