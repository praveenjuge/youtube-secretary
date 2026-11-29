import { test, expect } from '@playwright/test'
import { launch } from './helpers'

test.skip(process.env.YTS_REAL_DATA !== '1', 'needs real signed-in app data')

test('trend radar via web search, trend → idea, recording slot and urgency', async () => {
  test.setTimeout(600_000)
  const { app, page } = await launch()
  const call = <T,>(m: string, ...a: unknown[]): Promise<T> =>
    page.evaluate(([m, a]) => (window.bridge.invoke as (m: string, ...x: unknown[]) => Promise<unknown>)(m as string, ...(a as unknown[])), [m, a] as const) as Promise<T>

  await page.getByTestId('nav-trends').click()
  await page.getByTestId('scan-trends').click()
  await expect(page.getByTestId('scan-trends')).toContainText('Scan now', { timeout: 400_000 })
  const items = await call<{ title: string; url: string; source: string }[]>('listTrends', 'new')
  console.log('TRENDS', items.length, items.slice(0, 5).map((t) => `${t.source}: ${t.title} (${t.url})`))
  expect(items.length).toBeGreaterThan(0)
  await page.screenshot({ path: 'screens/trends.png' })
  await page.getByTestId('trend').first().getByTestId('trend-idea').click()
  await expect.poll(async () => (await call<unknown[]>('listTrends', 'used')).length).toBeGreaterThan(0)

  // Recording slot: preferred time, then calendar (needs Calendar automation permission)
  await call('setSettings', { useCalendar: false, recordingTime: '23:30' })
  const pref = await call<{ source: string; urgency: { level: number; message: string } }>('recordingSlot')
  console.log('SLOT preferred', JSON.stringify(pref).slice(0, 300))
  expect(pref.urgency.level).toBe(3)
  await call('setSettings', { useCalendar: true, recordingTime: '09:00' })
  const cal = await call<{ at: string | null; source: string; calendarError: string | null }>('recordingSlot')
  console.log('SLOT calendar', JSON.stringify(cal).slice(0, 300))
  await call('setSettings', { useCalendar: false, recordingTime: '16:00' })
  await page.getByTestId('nav-today').click()
  await expect(page.getByTestId('slot')).toBeVisible()
  await page.screenshot({ path: 'screens/today-slot.png' })
  await app.close()
})
