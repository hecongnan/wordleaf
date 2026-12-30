import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { emptyProgress, type Progress } from '../../web/src/data/model'
import { button, expect, local, phone, test, word } from './flows'

const date = '2026-12-30'
const noon = new Date(date + 'T12:00:00+08:00')
const words: { name: string }[] = JSON.parse(readFileSync('web/CET4_T.json', 'utf8'))

async function open(page: Page, change?: (st: Progress) => void) {
  const st = emptyProgress()
  st.chosen = true
  st.revision = 10
  change?.(st)
  await page.clock.setFixedTime(noon)
  await page.addInitScript((state) => {
    if (!localStorage.getItem('wordleaf1')) localStorage.setItem('wordleaf1', JSON.stringify(state))
  }, st)
  await page.goto('/')
  await expect(page.locator('.launch')).toBeVisible()
}
function calendar(st: Progress) {
  st.days[date] = 7
  st.cursor[0] = 59
  for (const [i, { name }] of words.slice(0, 59).entries()) {
    st.due['0-' + i] = { word: { name }, interval: 1, at: +noon + (i - 34) * 10800000 }
  }
}

test.describe('手机端学习反馈', () => {
  test.use({ ...phone, reducedMotion: 'reduce' })
  test('输入考试日期只提供估算，确认后才调整每日目标', async ({ page }) => {
    await open(page, (st) => {
      st.selected = 5
    })
    await page.locator('.goal-link').tap()
    await page.getByText('按考试日期估算').tap()
    const exam = page.getByLabel('考试日期', { exact: true })
    await exam.fill('2027-01-03')
    await expect(page.locator('.exam-result')).toContainText('请选更晚')
    await page.getByLabel('预留复习时间').selectOption('0')
    await expect(page.locator('.exam-result')).toContainText('超出每日 200')
    await page.getByLabel('预留复习时间').selectOption('14')
    await exam.fill('2027-03-30')
    await expect(page.locator('.exam-result')).toContainText('32 词')
    await button(page, '采用建议').tap()
    await expect(button(page, '保存目标')).toBeInViewport()
    await expect(page.getByLabel('自定义目标')).toHaveValue('32')
    expect((await local(page)).goal).toBe(20)
    await button(page, '保存目标').tap()
    await page.reload()
    await expect(page.locator('.measures h1')).toHaveText('今日新词 32 词')
    expect(JSON.stringify(await local(page))).not.toContain('2027-03-30')
  })
  test('没有语音时可以重试或仅对本组看词，改看词不会提前揭晓、计数或影响下一组', async ({ page }) => {
    await page.addInitScript(() =>
      Object.defineProperty(window, 'speechSynthesis', { value: undefined }),
    )
    await open(page, (st) => {
      st.settings.listening = true
      st.goal = 1
    })
    await button(page, '开始学习').tap()
    await expect(button(page, '重试朗读')).toBeVisible()
    await expect(page.locator('#dialog')).not.toContainText('cancel')
    await page.locator('.position').tap()
    await expect(page.locator('.trail')).toContainText('听音题')
    await expect(page.locator('.trail')).not.toContainText('cancel')
    await button(page, '关闭弹窗').tap()
    await button(page, '重试朗读').tap()
    await button(page, '本组改看词').tap()
    await expect(word(page)).toHaveText('cancel')
    await expect(page.locator('.definition')).toHaveCount(0)
    await page.reload()
    await expect(word(page)).toHaveText('cancel')
    expect((await local(page)).days[date]).toBeUndefined()
    await button(page, '点击查看释义').tap()
    await button(page, '下一个').tap()
    await button(page, '再学 10 词').tap()
    await expect(button(page, '本组改看词')).toBeVisible()
    expect((await local(page)).settings.listening).toBe(true)
  })
  test('原生朗读收到两档语速，旧请求的结束不会打断当前词，失败可在卡内恢复', async ({ page }) => {
    await page.addInitScript(() => {
      const requests: [string, string, number, number][] = []
      window.WordleafLocal = {
        versionName: () => '2.2.0',
        readProgress: () => '',
        saveProgress: () => true,
        checkUpdate: () => {},
        exportBackup: () => {},
        speak: () => false,
        stopSpeaking: () => {},
        speakWithRate(...args) {
          requests.push(args)
          document.body.dataset.requests = JSON.stringify(requests)
          return true
        },
      }
    })
    await open(page)
    const requests = () =>
      page.evaluate(
        () => JSON.parse(document.body.dataset.requests || '[]') as [string, string, number, number][],
      )
    const signal = async (idx: number, state: string) => {
      const id = (await requests())[idx][3]
      await page.evaluate(
        (detail) => window.dispatchEvent(new CustomEvent('wordleaf-speech', { detail })),
        { id, state },
      )
    }
    await button(page, '开始学习').tap()
    await button(page, '背词设置').tap()
    await button(page, '慢速').tap()
    await button(page, '正常').tap()
    await page.getByRole('switch', { name: /听音模式/ }).check()
    await button(page, '关闭弹窗').tap()
    await expect
      .poll(async () => (await requests()).map((r) => r.slice(0, 3)))
      .toEqual([
        ['Wordleaf', 'US', 0.72],
        ['Wordleaf', 'US', 0.93],
        ['cancel', 'US', 0.93],
      ])
    const play = button(page, '再听一遍')
    await signal(2, 'start')
    await expect(play).toHaveClass(/is-speaking/)
    await play.tap()
    await signal(3, 'start')
    await signal(2, 'done')
    await expect(play).toHaveClass(/is-speaking/)
    await signal(3, 'error')
    await expect(button(page, '重试朗读')).toBeVisible()
    await button(page, '重试朗读').tap()
    await signal(4, 'start')
    await signal(4, 'done')
    await expect(play).not.toHaveClass(/is-speaking/)
    await expect(button(page, '重试朗读')).toHaveCount(0)
  })
  test('自动发音失败时仍能撤销延后，下一词揭晓后撤销提示失效', async ({ page }) => {
    await page.addInitScript(() =>
      Object.defineProperty(window, 'speechSynthesis', { value: undefined }),
    )
    await open(page, (st) => {
      st.settings.autoSpeak = true
    })
    await button(page, '开始学习').tap()
    await button(page, '点击查看释义').tap()
    await button(page, '90 天后再复习').tap()
    await expect(word(page)).toHaveText('explosive')
    await expect(button(page, '撤销')).toBeVisible()
    await button(page, '撤销').tap()
    await expect(word(page)).toHaveText('cancel')
    await button(page, '90 天后再复习').tap()
    await expect(button(page, '撤销')).toBeVisible()
    await button(page, '点击查看释义').tap()
    await expect(button(page, '撤销')).toHaveCount(0)
    await expect(word(page)).toHaveText('explosive')
  })
  test('手动延后末词可以撤销并重新作答，未增加评分连胜', async ({ page }) => {
    await open(page, (st) => {
      st.goal = 1
    })
    await button(page, '开始学习').tap()
    await button(page, '加入模糊单词').tap()
    await button(page, '点击查看释义').tap()
    await button(page, '90 天后再复习').tap()
    await expect(page.locator('.summary h1')).toHaveText('今日目标已达成')
    await expect
      .poll(async () => (await local(page)).due['0-0'])
      .toMatchObject({ streak: 0, postponed: true, interval: 90 })
    await button(page, '撤销').tap()
    await expect(word(page)).toHaveText('cancel')
    await expect(page.locator('.definition')).toBeVisible()
    await expect(page.locator('.study-progress')).toHaveAttribute('value', '0')
    await button(page, '下一个').tap()
    await expect.poll(async () => (await local(page)).due['0-0']?.interval).toBe(0)
    const st = await local(page)
    expect(st.days[date]).toBe(1)
    expect(st.due['0-0'].postponed).toBeUndefined()
    expect(st.due['0-0'].interval).toBe(0)
  })
  test('首页直接进入一组复习，暂停后原位继续，结算可接剩余词', async ({ page }) => {
    await open(page, calendar)
    await expect(page.locator('.review-link')).toContainText('待复习 35 词')
    await expect(page.locator('.review-link')).toContainText('今天稍后另有 3 词到期')
    await button(page, '先复习 20 词').tap()
    await expect(word(page)).toHaveText('cancel')
    await button(page, '点击查看释义').tap()
    await button(page, '退出背词').tap()
    await button(page, '继续复习').tap()
    await expect(page.locator('.definition')).toBeVisible()
    await page.evaluate(() => {
      for (let i = 0; i < 39; i++) document.getElementById('tap-help')!.click()
    })
    await expect(button(page, '再复习 15 词')).toBeVisible()
    await button(page, '再复习 15 词').tap()
    await expect(page.locator('.position')).toContainText('本组复习 0 / 15')
    const st = await local(page)
    expect(st.days[date]).toBe(7)
    expect(st.stats[date].reviews).toBe(20)
  })
  test('热力图可按天选择，预测柱进入当天计划，默认隐藏释义', async ({ page }) => {
    await open(page, calendar)
    await page.locator('.stats-chip').tap()
    await expect(page.locator('.forecast-info')).toContainText('现在到期 35 词 · 今天稍后 3 词')
    await page.locator('.heat-cell').last().tap()
    await page.keyboard.press('ArrowLeft')
    await expect(page.locator('.heat-detail')).toContainText('12月23日')
    await page.keyboard.press('ArrowUp')
    await expect(page.locator('.heat-detail')).toContainText('12月22日')
    await button(page, '今天 38 词复习计划').tap()
    await expect(page.locator('.review-context')).toContainText('38 词')
    await expect(page.locator('.due-group')).toHaveCount(2)
    await expect(page.locator('.gloss')).toHaveCount(0)
    await button(page, '显示释义').tap()
    await expect(page.locator('.gloss').first()).toBeVisible()
    await button(page, '返回上一页').tap()
    await expect(page.locator('.heat-detail')).toContainText('12月22日')
    await button(page, '1/2 5 词复习计划').tap()
    await expect(page.locator('.review-context')).toContainText('2027/01/02 · 5 词')
    await expect(page.locator('.word-row')).toHaveCount(5)
    await expect(button(page, '开始复习')).toHaveCount(0)
    await button(page, '查看全部计划').tap()
    await expect(button(page, '开始复习')).toBeVisible()
  })
})
test('标记和达标反馈仅在完整动效下播放，回看后不会重复庆祝', async ({ page }) => {
  await open(page, (st) => {
    st.goal = 1
  })
  await button(page, '开始学习').click()
  await button(page, '加入模糊单词').click()
  await expect(page.locator('.toast .sparkle')).toBeVisible()
  const animation = () =>
    page.locator('.toast .sparkle').evaluate((el) => getComputedStyle(el, '::before').animationName)
  expect(await animation()).toBe('bookmark-burst')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect.poll(animation).toBe('none')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await button(page, '点击查看释义').click()
  await button(page, '下一个').click()
  await expect(page.locator('.summary .celebrate')).toHaveCount(1)
  await button(page, '上一个单词').click()
  await expect(word(page)).toHaveText('cancel')
  await button(page, '下一个').click()
  await expect(page.locator('.summary h1')).toBeVisible()
  await expect(page.locator('.summary .celebrate')).toHaveCount(0)
})

test('精确模式提示空格默认按记得前进，并支持 1-4 精细评分', async ({ page }) => {
  await open(page, (st) => {
    st.settings.precise = true
  })
  await button(page, '开始学习').click()
  await expect(page.locator('.study-shortcuts')).toContainText('Space')
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.study-shortcuts')).toContainText('Space 记得并下一词')
  await expect(page.locator('.study-shortcuts')).toContainText('1-4')
  await page.keyboard.press('Space')
  await expect(word(page)).toHaveText('explosive')
})
