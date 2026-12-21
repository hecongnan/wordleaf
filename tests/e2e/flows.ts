import { test as base, expect, type CDPSession, type Page } from '@playwright/test'
import type { Progress } from '../../web/src/data/model'
export { expect }
export const test = base.extend<{ verifyErrors: void }>({
  verifyErrors: [
    async ({ page }, use) => {
      const errors: string[] = []
      page.on('pageerror', (error) => errors.push(error.message))
      page.on('console', (msg) => {
        if (msg.type() === 'error' && /Content Security Policy|Uncaught/i.test(msg.text()))
          errors.push(msg.text().slice(0, 180))
      })
      await use()
      expect(errors).toEqual([])
    },
    { auto: true },
  ],
})
export const phone = { hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } }
export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
export const word = (page: Page) => page.locator('#sheet .focus-word')
// Send real touchscreen events so we also exercise Chromium's gesture handling.
export async function swipe(cdp: CDPSession, from: number, to: number, y: number) {
  for (const [type, x] of [
    ['touchStart', from],
    ['touchMove', (from + to) / 2],
    ['touchMove', to],
    ['touchEnd', to],
  ] as const)
    await cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
    })
}
export const local = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('wordleaf1') || '{}') as Progress)
export async function firstCard(page: Page) {
  await button(page, '选择词书').click()
  await page.locator('.volume-object').first().click()
  await button(page, '开始学习').click()
  await expect(word(page)).toHaveText('cancel')
}
export async function goal(page: Page, n: number) {
  await page.getByRole('button', { name: /调整目标/ }).click()
  await page.getByLabel('自定义目标').fill(String(n))
  await button(page, '保存目标').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}
export async function overflow(page: Page) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0)
}
