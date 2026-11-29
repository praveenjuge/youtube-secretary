import { test, expect } from '@playwright/test'
import { launch } from './helpers'

test('Vadivam icons, sidebar badges and the ⌘K palette', async () => {
  const { app, page } = await launch()
  await expect(page.locator('.side-item svg')).toHaveCount(12)
  await page.keyboard.press('Meta+k')
  await expect(page.getByTestId('palette')).toBeVisible()
  await page.keyboard.type('Record a Figma MCP video')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('palette')).toBeHidden()
  await expect(page.getByTestId('nav-pipeline').locator('.count')).toHaveText('1')
  await page.getByTestId('open-palette').click()
  await page.keyboard.type('pipe')
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('col-idea')).toContainText('Record a Figma MCP video')
  await page.screenshot({ path: 'screens/ui-pipeline.png' })
  await app.close()
})
