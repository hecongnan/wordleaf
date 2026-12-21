import { button, expect, firstCard, goal, local, phone, swipe, test, word } from './flows'

test.describe('触屏背词', () => {
  test.use(phone)
  test('快速双击不闪现释义，撤销后仍可单击揭晓', async ({ page }) => {
    await page.goto('/')
    await firstCard(page)
    await page.evaluate(() => {
      const sheet = document.getElementById('sheet')!
      new MutationObserver((changes) => {
        if (
          changes.some((m) =>
            Array.from(m.addedNodes).some(
              (n) =>
                n instanceof Element && (n.matches('.definition') || n.querySelector('.definition')),
            ),
          )
        )
          sheet.dataset.flashed = 'yes'
      }).observe(sheet, { childList: true, subtree: true })
    })
    const card = page.locator('#sheet')
    const tap = () => page.touchscreen.tap(175, 366)
    await tap()
    await tap()
    await expect(button(page, '撤销')).toBeVisible()
    await expect(card).not.toHaveAttribute('data-flashed')
    await expect(button(page, '移出模糊单词')).toBeVisible()
    await button(page, '撤销').tap()
    await expect(button(page, '加入模糊单词')).toBeVisible()
    await tap()
    await expect(card.locator('.definition')).toContainText('取消')
    await tap()
    await expect(word(page)).toHaveText('explosive')
    await expect(card.locator('.definition')).toHaveCount(0)
    await expect.poll(async () => Object.keys((await local(page)).fuzzy)).toEqual([])
  })
  test('左右滑动、上一词、退出与重载均不重复计数', async ({ page }) => {
    await page.goto('/')
    await firstCard(page)
    const cdp = await page.context().newCDPSession(page)
    await swipe(cdp, 299, 60, 350)
    await expect(word(page)).toHaveText('explosive')
    await swipe(cdp, 55, 299, 350)
    await expect(word(page)).toHaveText('cancel')
    await expect(page.locator('.meaning')).toHaveCount(1)
    await button(page, '下一个').tap()
    await expect(word(page)).toHaveText('explosive')
    await button(page, '退出背词').tap()
    await expect(page).toHaveURL(/#books$/)
    await button(page, '返回首页').tap()
    await button(page, '继续学习').tap()
    await button(page, '上一个单词').tap()
    await expect(word(page)).toHaveText('cancel')
    await page.reload()
    await expect(word(page)).toHaveText('cancel')
    await expect(page.locator('.meaning')).toContainText('取消')
    await page.getByRole('button', { name: /本组学习记录/ }).tap()
    await button(page, '返回当前单词').tap()
    await expect(word(page)).toHaveText('explosive')
    await expect.poll(async () => (await local(page)).cursor[0]).toBe(1)
  })
  test('长释义可纵向滚动，双指缩放后可平移阅读而不会切词', async ({ page }) => {
    await page.goto('/')
    await firstCard(page)
    await page.setViewportSize({ width: 680, height: 315 })
    await button(page, '点击查看释义').tap()
    const cdp = await page.context().newCDPSession(page)
    const card = page.locator('#sheet')
    for (const y of [221, 186, 154, 122, 83]) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: y === 221 ? 'touchStart' : 'touchMove',
        touchPoints: [{ x: 125, y }],
      })
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect.poll(() => card.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
    await expect(word(page)).toHaveText('cancel')
    for (const radius of [38, 59, 77, 110, 138]) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: radius === 38 ? 'touchStart' : 'touchMove',
        touchPoints: [
          { x: 340 - radius, y: 148, id: 0 },
          { x: 340 + radius, y: 148, id: 1 },
        ],
      })
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect(page.locator('html')).toHaveAttribute('data-zoomed', '')
    await expect(card).toHaveCSS('touch-action', 'manipulation')
    const offset = () => page.evaluate(() => window.visualViewport!.offsetLeft)
    const left = await offset()
    await swipe(cdp, 480, 188, 148)
    await expect.poll(offset).toBeGreaterThan(left)
    await expect(word(page)).toHaveText('cancel')
    await expect(card.locator('.definition')).toBeVisible()
  })
  test('长按朗读词与例句，读音按钮不触发切词', async ({ page }) => {
    await page.addInitScript(() => {
      const synth = window.speechSynthesis
      synth.getVoices = () => [{ lang: 'en-US', localService: true }] as SpeechSynthesisVoice[]
      Object.defineProperty(window, 'SpeechSynthesisUtterance', {
        value: class {
          constructor(public text: string) {}
        },
      })
      synth.speak = (line) => {
        document.body.dataset.spoken = line.text
      }
    })
    await page.goto('/')
    await firstCard(page)
    const hold = async (selector: string) => {
      const box = (await page.locator(selector).boundingBox())!
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      await page.mouse.down()
      await page.waitForTimeout(570)
      await page.mouse.up()
    }
    await hold('.focus-word')
    await expect(page.locator('body')).toHaveAttribute('data-spoken', 'cancel')
    await expect(page.locator('.meaning')).toHaveCount(0)
    await button(page, '点击查看释义').tap()
    await hold('.example [data-say]')
    await expect(page.locator('body')).toHaveAttribute('data-spoken', 'Our flight was cancelled.')
    await button(page, '朗读单词').tap()
    await expect(page.locator('body')).toHaveAttribute('data-spoken', 'cancel')
    await expect(word(page)).toHaveText('cancel')
  })
})

test('末词加入可撤销，目标达成后继续背诵，回看保持统计', async ({ page }) => {
  await page.goto('/')
  await goal(page, 1)
  await firstCard(page)
  await page.locator('#sheet').dblclick()
  await expect(button(page, '撤销')).toBeVisible()
  await button(page, '点击查看释义').click()
  await button(page, '下一个').click()
  await expect(page.getByRole('heading', { name: '今日目标已达成' })).toBeVisible()
  await button(page, '撤销').click()
  await expect(page.getByText('巩固本组模糊词')).toHaveCount(0)
  await button(page, '上一个单词').click()
  await expect(word(page)).toHaveText('cancel')
  await button(page, '下一个').click()
  await button(page, '再学 10 个').click()
  await expect(word(page)).toHaveText('explosive')
  await button(page, '上一个单词').click()
  await expect(word(page)).toHaveText('cancel')
  await button(page, '下一个').click()
  await expect.poll(async () => (await local(page)).session?.position).toBe(1)
  const st = await local(page)
  expect(st.due['0-0'].interval).toBe(1)
  expect(st.cursor[0]).toBe(1)
  expect(Object.keys(st.fuzzy)).toHaveLength(0)
})
test('精确模式的键盘评分和 FSRS 记忆记录', async ({ page }) => {
  await page.goto('/')
  await firstCard(page)
  await button(page, '背词设置').click()
  await button(page, '精确模式').click()
  await button(page, '关闭弹窗').click()
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.ratings button')).toHaveCount(4)
  await page.keyboard.press('ArrowRight')
  await expect(word(page)).toHaveText('cancel')
  await page.keyboard.press('3')
  await expect(word(page)).toHaveText('explosive')
  await page.keyboard.press('ArrowLeft')
  await expect(word(page)).toHaveText('cancel')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.ratings button')).toHaveCount(4)
  await page.keyboard.press('1')
  await expect.poll(async () => (await local(page)).cursor[0]).toBe(2)
  const state = await local(page)
  expect(state.due['0-0'].memory?.rating).toBe(3)
  expect(state.due['0-1'].memory?.rating).toBe(1)
  await page.reload()
  await expect(page.locator('#sheet .focus-word')).toBeVisible()
  await expect(button(page, '上一个单词')).toBeEnabled()
})
test('限时学习只计算前台学习时间，到点后可继续', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-04-01T12:00:00+08:00') })
  await page.goto('/')
  await button(page, '限时学习').click()
  await page.getByRole('button', { name: /^2 分钟/ }).click()
  await expect(word(page)).toHaveText('cancel')
  await page.clock.runFor(3000)
  await button(page, '背词设置').click()
  await page.clock.runFor(125000)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.clock.runFor(119000)
  await expect(page.getByRole('dialog', { name: '时间到了' })).toBeVisible()
  await button(page, '继续本组').click()
  await expect(word(page)).toHaveText('cancel')
  await expect.poll(async () => (await local(page)).session?.elapsed).toBe(120)
})
test('第二次按下在判定期内时，即使抬手较慢也不短暂揭晓', async ({ page }) => {
  await page.goto('/')
  await firstCard(page)
  await page.mouse.click(320, 240)
  await page.waitForTimeout(92)
  await page.mouse.down()
  await page.waitForTimeout(220)
  await expect(page.locator('.definition')).toHaveCount(0)
  await page.mouse.up()
  await expect(button(page, '撤销')).toBeVisible()
  await expect(page.locator('.definition')).toHaveCount(0)
  await page.waitForTimeout(3100)
  await expect(button(page, '撤销')).toHaveCount(0)
  await expect(button(page, '移出模糊单词')).toBeVisible()
})
test('禁用双击时连续点击直接切换，动态效果响应系统设置', async ({ page }) => {
  await page.goto('/')
  await firstCard(page)
  await button(page, '背词设置').click()
  await page.getByLabel('双击加入模糊单词').uncheck()
  await button(page, '关闭弹窗').click()
  await page.locator('#sheet').dblclick()
  await expect(word(page)).toHaveText('explosive')
  await expect(button(page, '撤销')).toHaveCount(0)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'off')
  await button(page, '上一个单词').click()
  await expect(word(page)).toHaveText('cancel')
  await expect(page.locator('.outgoing-word span,.touch-ink')).toHaveCount(0)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'full')
})
