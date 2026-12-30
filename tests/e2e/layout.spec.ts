import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { button, expect, firstCard, overflow, phone, swipe, test, word } from './flows'

async function audit(page: Page, label: string) {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  const issues = result.violations.map((r) => ({
    rule: r.id,
    level: r.impact,
    items: r.nodes.slice(0, 4).map((n) => [n.target, n.failureSummary?.slice(0, 190)]),
  }))
  expect.soft(issues, label).toEqual([])
}

test.describe('无障碍与布局', () => {
  test.use({ reducedMotion: 'reduce' })
  test('书架筛选、封面悬停、键盘翻书与焦点恢复', async ({ page }) => {
    await page.goto('/#books')
    await expect(page.locator('.volume')).toHaveCount(7)
    await button(page, '考研').click()
    await expect(page.locator('.volume')).toHaveCount(2)
    await page.locator('.volume-object').first().click()
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('dialog').locator('h3')).toHaveText('考研英语红宝书')
    await button(page, '下一本').click()
    await expect(page.getByRole('dialog').locator('h3')).toHaveText('考研英语词汇')
    await page.keyboard.press('Escape')
    await button(page, '全部').click()
    const first = page.locator('.volume-object').first()
    await first.hover()
    await expect(first.locator('.cover')).toHaveCSS('visibility', 'hidden')
    await first.click()
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('dialog').locator('h3')).toContainText('六级')
    await page.keyboard.press('ArrowLeft')
    await expect(page.getByRole('dialog').locator('h3')).toContainText('四级')
    await page.keyboard.press('Escape')
    await expect(first).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog')).toBeVisible()
    expect(
      await page.evaluate(
        () => document.getAnimations().filter((a) => a.playState === 'running').length,
      ),
    ).toBe(0)
  })
  test('日景、夜景、设置、书架、词卡和统计通过 WCAG 自动检测', async ({ page }) => {
    test.setTimeout(70000)
    await page.goto('/')
    await expect(page.locator('.daily-title')).toBeVisible()
    await audit(page, '首页')
    await button(page, '数据与设置').click()
    await page.getByLabel('山水场景').selectOption('night')
    await expect(page.locator('html')).toHaveAttribute('data-scene', 'night')
    await audit(page, '夜间设置')
    await page.keyboard.press('Escape')
    await expect(page.locator('.panorama.live')).toHaveClass(/night/)
    await audit(page, '夜间首页')
    await button(page, '学习统计').click()
    await button(page, '近 30 天').click()
    await audit(page, '统计')
    await button(page, '词书架').click()
    await audit(page, '词书架')
    await page.locator('.volume-object').first().click()
    await button(page, '开始学习').click()
    await expect(word(page)).toHaveText('cancel')
    await button(page, '点击查看释义').click()
    await audit(page, '词卡')
  })
})
test.describe('移动端', () => {
  test.use({ ...phone, reducedMotion: 'reduce' })
  test('滑动切书遵循当前分类和正在学习的词书置顶顺序', async ({ page }) => {
    await page.goto('/#books')
    await button(page, '四六级').tap()
    const volumes = page.locator('.volume-object')
    await volumes.last().tap()
    const title = page.getByRole('dialog').locator('h3')
    await expect(title).toHaveText('新东方六级词汇（乱序版）')
    const cover = (await page.locator('.book-info .bound').boundingBox())!
    const y = cover.y + cover.height / 2
    const cdp = await page.context().newCDPSession(page)
    await swipe(cdp, 228, 82, y)
    await expect(title).toHaveText('英语四级词汇')
    await swipe(cdp, 160, 296, y)
    await expect(title).toHaveText('新东方六级词汇（乱序版）')
    await button(page, '开始学习').tap()
    await expect(word(page)).toBeVisible()
    await button(page, '退出背词').tap()
    await expect(volumes.first()).toContainText('新东方六级')
    await volumes.first().tap()
    await button(page, '下一本').tap()
    await expect(title).toHaveText('英语四级词汇')
  })
  test('安全区、小屏竖屏与横屏布局，30 天可滚动统计', async ({ page }) => {
    test.setTimeout(52000)
    await page.goto('/')
    await expect(page.locator('.launch')).toBeVisible()
    await page.evaluate(() => {
      for (const [n, v] of Object.entries({ top: 42, bottom: 24, left: 0, right: 0 }))
        document.documentElement.style.setProperty('--android-safe-' + n, v + 'px')
    })
    for (const [width, height] of [
      [320, 568],
      [360, 740],
      [430, 932],
      [844, 390],
    ]) {
      await page.setViewportSize({ width, height })
      for (const route of ['home', 'review', 'books', 'fuzzy', 'stats', 'search']) {
        await page.evaluate((name) => (location.hash = name), route)
        await expect(page.locator('main')).toBeVisible()
        await expect(page).toHaveTitle(
          new RegExp(
            ['今日学习', '复习计划', '词书架', '模糊单词', '学习统计', '搜索单词'][
              ['home', 'review', 'books', 'fuzzy', 'stats', 'search'].indexOf(route)
            ],
          ),
        )
        await overflow(page)
        const head = (await page.locator('.masthead').boundingBox())!
        expect(head.y).toBeGreaterThanOrEqual(42)
        if (route === 'home' && width < 700) await expect(page.locator('.launch')).toBeInViewport()
        if (route === 'stats') {
          if (width === 320) await audit(page, '每周学习统计')
          await button(page, '近 30 天').click()
          await expect(page.locator('.columns button')).toHaveCount(30)
          await overflow(page)
        }
        if (route === 'books' && width < 700) {
          const [a, b, c] = await page
            .locator('.volume')
            .evaluateAll((nodes) => nodes.slice(0, 3).map((n) => n.getBoundingClientRect().y))
          expect(a).toBe(b)
          expect(c).toBeGreaterThan(a)
        }
      }
    }
    await page.setViewportSize({ width: 320, height: 568 })
    await button(page, '导航菜单').click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await button(page, '数据与设置').click()
    await page.getByLabel('山水场景').selectOption('dusk')
    await expect(page.locator('html')).toHaveAttribute('data-scene', 'dusk')
    await overflow(page)
    await page.keyboard.press('Escape')
    await button(page, '返回首页').click()
    await firstCard(page)
    await button(page, '背词设置').click()
    await button(page, '精确模式').click()
    await page.keyboard.press('Escape')
    await button(page, '点击查看释义').click()
    for (const [width, height] of [
      [320, 568],
      [360, 740],
      [844, 390],
    ]) {
      await page.setViewportSize({ width, height })
      await overflow(page)
      const footer = (await page.locator('.tool-row').boundingBox())!
      const header = (await page.locator('.study-top').boundingBox())!
      expect(header.y).toBeGreaterThanOrEqual(42)
      expect(footer.y + footer.height).toBeLessThanOrEqual(height - 24)
      await expect(page.locator('.ratings button').first()).toBeInViewport()
    }
  })
  test('手机导航、搜索结果和词条详情可用读屏访问', async ({ page }) => {
    await page.goto('/')
    await button(page, '导航菜单').tap()
    await audit(page, '导航')
    await page.keyboard.press('Escape')
    await button(page, '搜索单词').click()
    await page.getByRole('searchbox').fill('previous')
    await expect(page.getByRole('button', { name: /^previous\b.*查看完整释义/ })).toBeVisible()
    await audit(page, '查词')
    await page.getByRole('button', { name: /^previous\b.*查看完整释义/ }).tap()
    await page.getByLabel('释义来源').selectOption({ label: '新东方六级词汇（乱序版）' })
    await audit(page, '详情')
  })
})
