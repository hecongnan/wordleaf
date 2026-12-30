import type { Page } from '@playwright/test'
import { emptyProgress, type Progress } from '../../web/src/data/model'
import { button, expect, overflow, phone, test, word } from './flows'

const day = '2026-12-27'
const noon = new Date(day + 'T12:00:00+08:00')
async function prepare(page: Page, customize?: (st: Progress) => void) {
  await page.clock.setFixedTime(noon)
  const st = emptyProgress()
  st.chosen = true
  st.goal = 17
  st.days[day] = st.cursor[0] = 2
  st.revision = 10
  customize?.(st)
  await page.addInitScript((state) => {
    if (!localStorage.getItem('wordleaf1')) localStorage.setItem('wordleaf1', JSON.stringify(state))
  }, st)
  await page.goto('/')
  await expect(button(page, '继续学习')).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
}

test.use({ ...phone, reducedMotion: 'reduce' })

test('首页、当前词、回看和学习记录分别显示完成数和组内序号', async ({ page }) => {
  await prepare(page)
  const goal = page.getByRole('button', { name: /调整目标/ })
  await expect(page.locator('.measures h1')).toHaveText('剩余新词 15 词')
  await expect(goal).toContainText('今日已学 2 / 17 词')
  await button(page, '继续学习').tap()
  const position = page.locator('.position')
  const bar = page.locator('.study-progress')
  await expect(word(page)).toHaveText('numerous')
  await expect(position).toContainText('今日已学 2 / 17')
  await expect(bar).toHaveAttribute('value', '2')
  await expect(bar).toHaveAttribute('max', '17')
  await button(page, '点击查看释义').tap()
  await expect(position).toContainText('今日已学 2 / 17')
  await button(page, '下一个').tap()
  await expect(position).toContainText('今日已学 3 / 17')
  await button(page, '上一个单词').tap()
  await expect(position).toContainText('回看 3 / 17')
  await expect(bar).toHaveAttribute('value', '3')
  await position.tap()
  await expect(page.locator('.trail [aria-current]')).toContainText('第 1 词')
  await expect(page.locator('.trail button').last()).toContainText('第 2 词')
  await button(page, '返回当前单词').tap()
  await button(page, '退出背词').tap()
  await expect(goal).toContainText('今日已学 3 / 17 词')
  await goal.tap()
  await page.getByLabel('自定义目标').fill('8')
  await expect(page.getByRole('status').filter({ hasText: '保存后还剩 5 词' })).toBeVisible()
  await button(page, '保存目标').tap()
  await expect(page.locator('.measures h1')).toHaveText('剩余新词 5 词')
})

for (const precise of [false, true]) {
  test((precise ? '精确' : '轻松') + '模式揭晓不挪动单词，小屏只有一排操作', async ({ page }) => {
    await prepare(page, (st) => {
      st.settings.precise = precise
    })
    await button(page, '继续学习').tap()
    for (const [width, height] of [
      [390, 844],
      [320, 568],
      [844, 390],
    ]) {
      await page.setViewportSize({ width, height })
      const before = (await word(page).boundingBox())!
      await button(page, '点击查看释义').tap()
      await expect(page.locator('.definition')).toBeVisible()
      const after = (await word(page).boundingBox())!
      expect(Math.abs(after.y - before.y)).toBeLessThan(1)
      expect(Math.abs(after.x - before.x)).toBeLessThan(1)
      await overflow(page)
      await expect(page.locator('.study-tools .tool-row')).toHaveCount(1)
      const tools = page.locator('.study-tools button')
      await expect(tools).toHaveCount(4)
      for (const b of await tools.all()) {
        const box = (await b.boundingBox())!
        expect(box.height).toBeGreaterThanOrEqual(44)
        expect(box.y + box.height).toBeLessThanOrEqual(height)
      }
      await expect(button(page, '朗读单词')).toBeInViewport()
      await expect(button(page, '加入模糊单词')).toBeInViewport()
      if (precise) {
        await expect(page.locator('.ratings small')).toHaveCount(4)
        await page.locator('.ratings button').nth(2).tap()
      } else await button(page, '下一个').tap()
      await expect(page.locator('.definition')).toHaveCount(0)
    }
  })
}

test('从书架查词后原路返回，保留当前分类和阅读位置', async ({ page }) => {
  await prepare(page)
  await page.setViewportSize({ width: 320, height: 568 })
  await page.locator('.book-link').tap()
  await button(page, '四六级').tap()
  await expect(page.locator('.volume')).toHaveCount(3)
  const scroll = await page.evaluate(() => {
    window.scrollTo(0, document.body.scrollHeight)
    return scrollY
  })
  expect(scroll).toBeGreaterThan(0)
  await page.keyboard.press('Control+k')
  await expect(page.getByRole('searchbox')).toBeFocused()
  await page.getByRole('searchbox').fill('cancel')
  await expect(page.locator('.search-row').first()).toBeVisible()
  await button(page, '返回上一页').tap()
  await expect(button(page, '四六级')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.volume')).toHaveCount(3)
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(scroll)
  await page.evaluate(() => window.Wordleaf.back())
  await expect(button(page, '继续学习')).toBeVisible()
  await page.locator('.book-link').tap()
  await expect(button(page, '全部')).toHaveAttribute('aria-pressed', 'true')
})

test('学习统计逐日切换词数与次数，柱高只跟随所选单位', async ({ page }) => {
  await prepare(page, (st) => {
    st.days['2026-12-26'] = 4
    st.stats[day] = { reviews: 6, seconds: 90 }
    st.stats['2026-12-26'] = { reviews: 0, seconds: 80 }
  })
  await page.getByRole('button', { name: /近七天，学习了 2 天/ }).tap()
  const columns = page.locator('.columns button')
  const heights = () =>
    page
      .locator('.bar i')
      .evaluateAll((bars) => bars.slice(-2).map((el) => el.getBoundingClientRect().height))
  const [yesterday, today] = await heights()
  expect(today).toBeGreaterThan(0)
  expect(yesterday).toBeCloseTo(today * 2, 0)
  await page.getByRole('button', { name: /复习次数/ }).tap()
  const [zero, reviews] = await heights()
  expect(zero).toBe(0)
  expect(reviews).toBeGreaterThan(0)
  await expect(columns.last()).toHaveAccessibleName('12月27日 周日 6 次复习，新学 2 词')
  await columns.nth(5).tap()
  await expect(page.locator('.activity p')).toHaveText('12月26日 · 新学 4 词 · 复习 0 次')
  await button(page, '近 30 天').tap()
  await expect(columns).toHaveCount(30)
  await expect(columns.last()).toBeInViewport()
})

test('昼夜切换保留操作位置，切回当前时段后继续随时间变化', async ({ page }) => {
  await prepare(page)
  const pageRoot = page.locator('html')
  const launch = button(page, '继续学习')
  const box = await launch.boundingBox()
  await button(page, '切换到夜间').tap()
  await expect(pageRoot).toHaveAttribute('data-scene', 'night')
  await expect(page.locator('.panorama.live')).toHaveClass(/night/)
  expect(await launch.boundingBox()).toEqual(box)
  await button(page, '切换到日间').tap()
  await expect(pageRoot).toHaveAttribute('data-scene', 'day')
  await button(page, '导航菜单').tap()
  await button(page, '数据与设置').tap()
  await expect(page.getByLabel('山水场景')).toHaveValue('auto')
})

test('最后一个新词达标后可直接结束，加练不会再次庆祝达标', async ({ page }) => {
  await prepare(page, (st) => {
    st.goal = 3
    st.cursor[0] = 2605
  })
  await button(page, '继续学习').tap()
  await button(page, '加入模糊单词').tap()
  await button(page, '点击查看释义').tap()
  await button(page, '下一个').tap()
  await expect(page.locator('.summary h1')).toHaveText('今日目标已达成')
  await expect(page.locator('.summary .primary')).toHaveText('回到首页')
  await expect(page.locator('.summary p')).toContainText('本组新学 1 词')
  await expect(button(page, '巩固本组模糊词 · 1 词')).toBeVisible()
  await button(page, '上一个单词').tap()
  await expect(page.locator('.study-progress')).toHaveAttribute('value', '3')
  await button(page, '下一个').tap()
  await button(page, '再学 1 词').tap()
  await expect(page.locator('.position')).toContainText('本组加练 0 / 1')
  await button(page, '点击查看释义').tap()
  await button(page, '下一个').tap()
  await expect(page.locator('.summary h1')).toHaveText('本组学习完成')
  await button(page, '回到首页').tap()
  await expect(page.locator('.goal-link')).toContainText('今日已学 4 / 3 词')
  await expect(button(page, '选择下一本')).toBeVisible()
})

test('手机复习列表可直接标记和撤销，回到模糊词保留筛选', async ({ page }) => {
  await prepare(page, (st) => {
    st.due['0-0'] = { word: { name: 'cancel' }, at: +noon - 1500, interval: 1 }
    st.due['0-1'] = { word: { name: 'explosive' }, at: +noon - 1000, interval: 1 }
  })
  await page.getByRole('button', { name: /待复习/ }).tap()
  await expect(page.getByRole('button', { name: /待复习/ })).toHaveCount(1)
  await button(page, '加入模糊单词 cancel').tap()
  await button(page, '撤销').tap()
  await expect(button(page, '加入模糊单词 cancel')).toBeEnabled()
  await button(page, '加入模糊单词 cancel').tap()
  await button(page, '返回首页').tap()
  await page.getByRole('button', { name: /模糊词/ }).tap()
  await page.getByLabel('词书筛选').selectOption({ label: '英语四级词汇' })
  await button(page, '反复遗忘').tap()
  await button(page, '搜索单词').tap()
  await button(page, '返回上一页').tap()
  await expect(page.getByLabel('词书筛选')).toHaveValue('英语四级词汇')
  await expect(button(page, '反复遗忘')).toHaveAttribute('aria-pressed', 'true')
})

test('窄屏长单词保持完整，简洁模式不对正文启动布局过渡', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await prepare(page, (st) => {
    st.selected = 1
    st.cursor[1] = 699
    st.settings.motion = 'simple'
  })
  await button(page, '继续学习').tap()
  await expect(word(page)).toHaveText('telecommunications')
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'simple')
  const lines = () =>
    word(page).evaluate((el) => {
      const range = document.createRange()
      range.selectNodeContents(el)
      return range.getClientRects().length
    })
  await page.evaluate(() => document.fonts.ready)
  expect(await lines()).toBe(1)
  await button(page, '点击查看释义').tap()
  await expect(page.locator('.definition')).toHaveCSS('transition-duration', '0s')
  expect(await lines()).toBe(1)
  await overflow(page)
  await button(page, '背词设置').tap()
  await expect(page.getByLabel('山水场景')).toBeHidden()
  await page.locator('.appearance summary').tap()
  await expect(page.getByLabel('山水场景')).toBeVisible()
  await button(page, '关闭').tap()
  await button(page, '关闭弹窗').tap()
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'off')
  await expect(word(page)).toHaveText('telecommunications')
  await expect(page.locator('.definition')).toBeVisible()
})

test('大字号和系统安全区内，首页入口和书架排版保持可用', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await prepare(page, (st) => {
    st.goal = 200
    st.days[day] = 126
    st.cursor[0] = 2124
    st.settings.scene = 'night'
  })
  await page.evaluate(() => {
    const root = document.documentElement
    root.style.fontSize = '125%'
    root.style.setProperty('--android-safe-top', '42px')
    root.style.setProperty('--android-safe-bottom', '24px')
  })
  await overflow(page)
  await expect(button(page, '继续学习')).toBeInViewport({ ratio: 1 })
  await expect(button(page, '限时学习')).toBeInViewport({ ratio: 1 })
  await page.locator('.book-link').tap()
  await overflow(page)
  await expect(page.locator('.volume')).toHaveCount(7)
  for (const cover of await page.locator('.endpaper').all())
    await expect(cover).toHaveCSS('overflow', 'hidden')
  await button(page, '导航菜单').tap()
  await button(page, '学习统计').tap()
  await overflow(page)
  await expect(page.locator('.totals b').first()).toContainText('126 词')
  expect(
    await page
      .locator('.totals b')
      .first()
      .evaluate((el) => el.clientHeight / parseFloat(getComputedStyle(el).lineHeight)),
  ).toBeLessThan(1.5)
})
