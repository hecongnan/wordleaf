import type { Page } from '@playwright/test'
import { button, expect, goal, local, phone, test, word } from './flows'

const time = new Date('2026-09-08T13:00:00+08:00')

async function setup(page: Page, reviews = 0) {
  await page.addInitScript(
    ({ now, reviews }) => {
      if (localStorage.getItem('wordleaf1')) return
      const due = Object.fromEntries(
        ['cancel', 'explosive']
          .slice(0, reviews)
          .map((name, i) => ['0-' + i, { word: { name }, at: now - 1000 + i, interval: 1 }]),
      )
      localStorage.setItem(
        'wordleaf1',
        JSON.stringify({
          schema: 3,
          catalogRevision: 1,
          revision: 1,
          selected: 0,
          chosen: true,
          goal: 17,
          cursor: { 0: reviews },
          days: {},
          due,
        }),
      )
    },
    { now: +time, reviews },
  )
  await page.goto('/')
  await expect(button(page, '开始学习')).toBeVisible()
}

async function next(page: Page) {
  await button(page, '点击查看释义').click()
  await button(page, '下一个').click()
}

async function startTimed(page: Page) {
  await button(page, '限时学习').click()
  await page.getByRole('button', { name: /^2 分钟/ }).click()
  await expect(page.locator('.position small')).toBeVisible()
}

async function openReviews(page: Page) {
  await page.getByRole('button', { name: /待复习/ }).click()
  await button(page, '开始复习').click()
  await expect(word(page)).toHaveText('cancel')
}

test.use(phone)

test('第一词已揭晓，完成一次复习并重启后仍为继续学习', async ({ page }) => {
  await page.clock.setFixedTime(time)
  await setup(page, 1)
  await button(page, '开始学习').click()
  await button(page, '点击查看释义').click()
  await button(page, '退出背词').click()
  await openReviews(page)
  await next(page)
  await expect(button(page, '继续学习 · 还剩 17 词')).toBeVisible()
  await button(page, '回到首页').click()
  await page.reload()
  await button(page, '继续学习').click()
  await expect(word(page)).toHaveText('explosive')
  await expect(page.locator('#sheet .definition')).toBeVisible()
  await expect(page.locator('.position')).toContainText('1 / 17')
  await expect(page.locator('.study-progress')).toHaveAttribute('value', '0')
})

test('复习结算页接续当天剩余的新词和揭晓状态，回看不重复计数', async ({ page }) => {
  await page.clock.setFixedTime(time)
  await setup(page, 1)
  await button(page, '开始学习').click()
  await next(page)
  await next(page)
  await button(page, '点击查看释义').click()
  const current = await word(page).innerText()
  await button(page, '退出背词').click()
  await openReviews(page)
  await next(page)
  await button(page, '继续学习 · 还剩 15 词').click()
  await expect(word(page)).toHaveText(current)
  await expect(page.locator('#sheet .definition')).toBeVisible()
  await expect(page.locator('.position')).toContainText('3 / 17')
  await expect(page.locator('.study-progress')).toHaveAttribute('value', '2')
  await button(page, '上一个单词').click()
  await button(page, '下一个').click()
  await expect(word(page)).toHaveText(current)
  await next(page)
  await expect.poll(async () => (await local(page)).days).toEqual({ '2026-09-08': 3 })
  const state = await local(page)
  expect(state.cursor[0]).toBe(4)
  expect(state.stats['2026-09-08'].reviews).toBe(1)
})

test('从限时切回每日计划不带倒计时，两种方式学过的词都只计一次', async ({ page }) => {
  await page.clock.install({ time })
  await setup(page)
  await startTimed(page)
  await expect(page.locator('.position')).toContainText('1 / 10')
  await page.clock.runFor(3000)
  await next(page)
  await next(page)
  await button(page, '退出背词').click()
  await button(page, '限时学习').click()
  await button(page, '按每日计划学习').click()
  await expect(page.locator('.position small')).toHaveCount(0)
  await expect(word(page)).toHaveText('numerous')
  await expect(page.locator('.position')).toContainText('3 / 17')
  await expect(page.locator('.study-progress')).toHaveAttribute('value', '2')
  await next(page)
  const fourth = await word(page).innerText()
  await button(page, '退出背词').click()
  await page.reload()
  await button(page, '限时学习').click()
  await page.getByRole('button', { name: /^继续限时学习.*剩余 1:/ }).click()
  await expect(page.locator('.position small')).toContainText('1:')
  await expect(word(page)).toHaveText(fourth)
  await next(page)
  const fifth = await word(page).innerText()
  await button(page, '退出背词').click()
  await button(page, '继续学习').click()
  await expect(word(page)).toHaveText(fifth)
  await expect(page.locator('.position')).toContainText('5 / 17')
  await expect(page.locator('.study-progress')).toHaveAttribute('value', '4')
  await expect(page.locator('.position small')).toHaveCount(0)
  const state = await local(page)
  expect(state.days).toEqual({ '2026-09-08': 4 })
  expect(state.cursor[0]).toBe(4)
})

test('限时第一词未学完可进入完整每日组，隔日清掉两个组，保留词书位置', async ({ page }) => {
  await page.clock.setFixedTime(time)
  await setup(page)
  await startTimed(page)
  await button(page, '退出背词').click()
  await button(page, '限时学习').click()
  await button(page, '按每日计划学习').click()
  await expect(page.locator('.position')).toContainText('1 / 17')
  await expect(page.locator('.position small')).toHaveCount(0)
  await next(page)
  await button(page, '点击查看释义').click()
  await button(page, '退出背词').click()
  await expect.poll(async () => (await local(page)).paused?.timed?.targetMinutes).toBe(2)
  await page.clock.setFixedTime(new Date(+time + 86400000))
  await page.reload()
  await expect(button(page, '开始学习')).toBeVisible()
  await button(page, '限时学习').click()
  await expect(page.getByText('继续限时学习')).toHaveCount(0)
  await button(page, '按每日计划学习').click()
  await expect(word(page)).toHaveText('explosive')
  await expect(page.locator('.definition')).toHaveCount(0)
  await expect(page.locator('.position')).toContainText('1 / 17')
  await expect.poll(async () => (await local(page)).paused).toBeUndefined()
})

test('修改目标再进入时保留当前词和已完成量，达标后才显示加练', async ({ page }) => {
  await page.clock.setFixedTime(time)
  await setup(page)
  await button(page, '开始学习').click()
  await next(page)
  await button(page, '点击查看释义').click()
  for (const n of [22, 2]) {
    await button(page, '退出背词').click()
    await goal(page, n)
    await button(page, '继续学习').click()
    await expect(word(page)).toHaveText('explosive')
    await expect(page.locator('#sheet .definition')).toBeVisible()
    await expect(page.locator('.position')).toContainText('2 / ' + n)
    await expect(page.locator('.study-progress')).toHaveAttribute('value', '1')
  }
  await button(page, '下一个').click()
  await expect(page.getByRole('heading', { name: '今日目标已达成' })).toBeVisible()
  await button(page, '再学 10 词').click()
  await expect(word(page)).toHaveText('numerous')
  await expect(page.locator('.position')).toContainText('1 / 10')
})

test('复习尚未结束时可以直接切回每日计划，再原位继续复习', async ({ page }) => {
  await page.clock.setFixedTime(time)
  await setup(page, 2)
  await openReviews(page)
  await next(page)
  await button(page, '点击查看释义').click()
  await button(page, '退出背词').click()
  await button(page, '返回首页').click()
  await button(page, '开始学习').click()
  await expect(word(page)).toHaveText('numerous')
  await next(page)
  await button(page, '退出背词').click()
  await page.getByRole('button', { name: /待复习/ }).click()
  await button(page, '继续复习').click()
  await expect(word(page)).toHaveText('explosive')
  await expect(page.locator('.definition')).toBeVisible()
  await button(page, '下一个').click()
  await expect(button(page, '继续学习 · 还剩 16 词')).toBeVisible()
})

test('背词中修改目标立即生效，调低到已学数量就回到首页', async ({ page }) => {
  await page.clock.setFixedTime(time)
  await setup(page)
  await button(page, '开始学习').click()
  await next(page)
  await button(page, '点击查看释义').click()
  for (const n of [25, 1]) {
    await button(page, '背词设置').click()
    await page.getByRole('button', { name: /每日新词目标/ }).click()
    await page.getByLabel('自定义目标').fill(String(n))
    await button(page, '保存目标').click()
    if (n === 25) {
      await expect(page.locator('.position')).toContainText('2 / 25')
      await expect(page.locator('.definition')).toBeVisible()
    }
  }
  await expect(button(page, '再学 10 词')).toBeVisible()
  await page.reload()
  await expect(button(page, '再学 10 词')).toBeVisible()
  await button(page, '再学 10 词').click()
  await expect(word(page)).toHaveText('explosive')
  await expect(page.locator('.definition')).toHaveCount(0)
  await expect.poll(async () => (await local(page)).days).toEqual({ '2026-09-08': 1 })
})

test('午夜定时器未触发时点击昨日加练按钮也会开启今天的计划', async ({ page }) => {
  await page.clock.setFixedTime(time)
  await setup(page)
  await goal(page, 1)
  await button(page, '开始学习').click()
  await next(page)
  await button(page, '回到首页').click()
  const extra = button(page, '再学 10 词')
  await expect(extra).toBeVisible()
  await page.clock.setFixedTime(new Date(+time + 86400000))
  await extra.click()
  await expect(word(page)).toHaveText('explosive')
  await expect(page.locator('.position')).toContainText('1 / 1')
  await expect(page.locator('.study-progress')).toHaveAttribute('value', '0')
})

test('用另一本书限时学习，保留每日词书和释义，只扣除新学词数', async ({ page }) => {
  await page.clock.setFixedTime(time)
  await setup(page)
  await button(page, '开始学习').click()
  await next(page)
  await button(page, '点击查看释义').click()
  await button(page, '退出背词').click()
  await button(page, '限时学习').click()
  await page.getByLabel('学习词书').selectOption('1')
  await page.getByRole('button', { name: /^2 分钟/ }).click()
  await next(page)
  await button(page, '退出背词').click()
  await button(page, '继续学习').click()
  await expect(word(page)).toHaveText('explosive')
  await expect(page.locator('.definition')).toBeVisible()
  await expect(page.locator('.position')).toContainText('3 / 17')
  await expect(page.locator('.study-progress')).toHaveAttribute('value', '2')
  await expect.poll(async () => (await local(page)).cursor).toEqual({ 0: 1, 1: 1 })
})

test('小屏能同时看到限时剩余时间和每日计划入口', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.clock.setFixedTime(time)
  await setup(page)
  await button(page, '限时学习').click()
  await page.getByLabel('学习词书').selectOption('5')
  await page.getByRole('button', { name: /^2 分钟/ }).click()
  await button(page, '退出背词').click()
  await button(page, '限时学习').click()
  const timed = page.getByRole('button', { name: /继续限时学习.*新东方六级.*剩余 2:00/ })
  await expect(timed).toBeInViewport({ ratio: 1 })
  await expect(button(page, '按每日计划学习')).toBeInViewport({ ratio: 1 })
  for (const node of [timed.locator('b'), timed.locator('time')]) {
    await expect
      .poll(() => node.evaluate((el) => el.clientHeight / parseFloat(getComputedStyle(el).lineHeight)))
      .toBeLessThan(1.1)
  }
})
