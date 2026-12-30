import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Page } from '@playwright/test'
import { books } from '../../web/src/data/catalog'
import { emptyProgress } from '../../web/src/data/model'
import { button, expect, firstCard, goal, local, test, word } from './flows'

const fixture = {
  selected: 0,
  goal: 20,
  cursor: { 0: 1 },
  days: { '2025-03-03': 1 },
  revision: 42,
  saved: { '0-0': { name: 'cancel', trans: ['vt. 取消'] } },
  due: { '0-0': { word: { name: 'cancel' }, interval: 1, at: 1730000000000 } },
  fuzzy: { 'w:cancel': { key: '0-0', word: { name: 'cancel' }, added: 1710000000000 } },
}
async function backup(page: Page) {
  await button(page, '数据与设置').click()
  await button(page, '学习记录备份').click()
  await expect(page.getByRole('dialog', { name: '学习记录备份' })).toBeVisible()
}
test('1.x 数据迁移，旧词可回看，进度、模糊词、复习、收藏和快照都保留', async ({ page }) => {
  await page.addInitScript((d) => {
    if (!localStorage.getItem('wordleaf1')) localStorage.setItem('wordleaf1', JSON.stringify(d))
  }, fixture)
  await page.goto('/')
  await page.locator('[data-act=learn]').click()
  await expect(word(page)).toHaveText('explosive')
  await button(page, '上一个单词').click()
  await expect(word(page)).toHaveText('cancel')
  await expect(page.locator('.meaning')).toContainText('取消')
  await button(page, '下一个').click()
  await button(page, '退出背词').click()
  await expect(page.locator('.launch')).toBeVisible()
  const data = await local(page)
  expect(data).toMatchObject({ schema: 3, cursor: { 0: 1 }, days: fixture.days, saved: fixture.saved })
  expect(data.fuzzy['0:cancel'].key).toBe('0-0')
  expect(data.due['0-0'].at).toBe(1730000000000)
  await backup(page)
  await button(page, '恢复升级前的快照').click()
  await expect(page.getByRole('dialog')).toContainText('1 / 2607')
  await button(page, '取消').click()
  await page.keyboard.press('Escape')
  await button(page, '数据与设置').click()
  await button(page, '历史收藏').click()
  await button(page, '全部迁入模糊单词').click()
  await expect.poll(async () => (await local(page)).saved).toEqual({})
  await button(page, '复习').click()
  await button(page, '开始复习').click()
  await expect(word(page)).toHaveText('cancel')
  await expect
    .poll(async () => {
      const daily = (await local(page)).paused?.daily
      return daily?.items[daily.position].word.name
    })
    .toBe('explosive')
  await button(page, '点击查看释义').click()
  await button(page, '下一个').click()
  await button(page, '回到首页').click()
  await button(page, '学习统计').click()
  await expect(page.locator('.totals div').nth(1)).toContainText('复习次数1')
  await expect.poll(async () => (await local(page)).due['0-0'].interval).toBe(2)
})
test('本地 JSON 导出、预览、恢复、撤销和无效文件保护', async ({ page }) => {
  await page.goto('/')
  await goal(page, 36)
  await firstCard(page)
  await button(page, '加入模糊单词').click()
  await button(page, '点击查看释义').click()
  await button(page, '下一个').click()
  await button(page, '退出背词').click()
  await button(page, '首页').click()
  await backup(page)
  const file = page.waitForEvent('download')
  await button(page, '导出备份').click()
  const saved = await file
  const path = await saved.path()
  const data = JSON.parse(await readFile(path, 'utf-8'))
  expect(data.progress.due['0-0'].word.trans[0]).toContain('取消')
  expect(data.progress.session.position).toBe(1)
  expect(data.progress.revision).toBeUndefined()
  await page.keyboard.press('Escape')
  await goal(page, 50)
  await backup(page)
  const input = page.locator('input[type=file]')
  await input.setInputFiles({
    name: 'broken.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{'),
  })
  await expect(page.getByRole('dialog')).toContainText('文件不是有效的 JSON')
  await input.setInputFiles(path)
  await expect(page.getByRole('dialog', { name: '恢复预览' })).toContainText('每日目标 36 词')
  const compare = page.getByRole('table', { name: '恢复前后词数对比' })
  await expect(compare.getByRole('row').filter({ hasText: '四级词汇' }).locator('td')).toHaveText([
    '1',
    '1 / 2607',
  ])
  const guard = page.waitForEvent('download')
  await button(page, '先导出本机备份').click()
  const guardFile = await guard
  expect(guardFile.suggestedFilename()).toContain('before-restore')
  expect(JSON.parse(await readFile(await guardFile.path(), 'utf-8')).progress.goal).toBe(50)
  await expect.poll(async () => (await local(page)).goal).toBe(50)
  await button(page, '确认恢复').click()
  await expect(page.getByRole('button', { name: /今日已学.*36.*调整目标/ })).toBeVisible()
  await page.reload()
  await backup(page)
  await button(page, '恢复到上次导入前').click()
  await button(page, '确认恢复').click()
  await expect(page.getByRole('button', { name: /今日已学.*50.*调整目标/ })).toBeVisible()
  await button(page, '继续学习').click()
  await expect(word(page)).toHaveText('explosive')
  await button(page, '上一个单词').click()
  await expect(button(page, '移出模糊单词')).toBeVisible()
})
test('恢复预览提示会回退的词书和被覆盖的模糊词，取消不改本机', async ({ page }) => {
  await page.goto('/')
  await firstCard(page)
  await button(page, '加入模糊单词').click()
  await button(page, '点击查看释义').click()
  await button(page, '下一个').click()
  await button(page, '退出背词').click()
  await backup(page)
  const data = {
    ...emptyProgress(),
    chosen: true,
    cursor: { 1: 8 },
    fuzzy: { '0:explosive': { key: '0-1', word: { name: 'explosive' }, added: 1710000000000 } },
  }
  await page.locator('input[type=file]').setInputFiles({
    name: 'earlier.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        format: 'Wordleaf',
        version: 3,
        books: books.map((book) => book.id),
        exportedAt: new Date(),
        progress: data,
      }),
    ),
  })
  await expect(page.getByRole('dialog')).toContainText('1 本词书的进度会回退，1 个本机模糊词不在备份中')
  await expect(
    page.locator('.backup-compare tbody tr').filter({ hasText: '四级词汇' }).locator('td'),
  ).toHaveText(['1', '↓ 0 / 2607'])
  await button(page, '取消').click()
  const st = await local(page)
  expect(st.cursor).toEqual({ '0': 1 })
  expect(Object.keys(st.fuzzy)).toEqual(['0:cancel'])
})
test('离线桌面文件首次学习、离线查词与重载保持可用', async ({ page, context }) => {
  const requests: string[] = []
  page.on('request', (r) => {
    if (r.url().startsWith('http')) requests.push(r.url())
  })
  await context.setOffline(true)
  await page.goto(pathToFileURL(resolve('build/Wordleaf-Desktop.html')).href)
  await firstCard(page)
  await page.keyboard.press('Space')
  await expect(page.locator('.meaning')).toHaveCount(1)
  await page.keyboard.press('Space')
  await expect(word(page)).toHaveText('explosive')
  await page.reload()
  await expect(word(page)).toHaveText('explosive')
  await button(page, '退出背词').click()
  await button(page, '搜索单词').click()
  await page.getByRole('searchbox').fill('costume')
  await expect(page.getByRole('button', { name: /^costume\b.*查看完整释义/ })).toBeVisible()
  expect(requests).toEqual([])
})
test('未完成组重载直接恢复，Android 的本地桥也会保存并在进入时检查新版', async ({ page }) => {
  await page.addInitScript((d) => {
    const disk = window.sessionStorage
    if (!disk.getItem('native')) disk.setItem('native', JSON.stringify(d))
    window.WordleafLocal = {
      readProgress: () => disk.getItem('native')!,
      saveProgress(text) {
        disk.setItem('native', text)
        return true
      },
      versionName: () => '2.0.2',
      speak: () => true,
      exportBackup: () => {},
      checkUpdate: () => {},
      autoUpdate() {
        disk.setItem('checked', 'yes')
      },
    }
  }, fixture)
  await page.goto('/')
  await page.locator('[data-act=learn]').click()
  await expect(word(page)).toHaveText('explosive')
  await page.keyboard.press('Space')
  await expect(page.locator('.definition')).toBeVisible()
  await page.evaluate(() => window.Wordleaf.flush())
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await expect(word(page)).toHaveText('explosive')
  await expect(page.locator('.definition')).toBeVisible()
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('checked'))).toBe('yes')
  await page.evaluate(() => window.Wordleaf.back())
  await expect(page.locator('.launch')).toBeVisible()
  await button(page, '数据与设置').click()
  await page.getByLabel('打开时提醒新版本').uncheck()
  await expect.poll(async () => (await local(page)).settings.checkUpdates).toBe(false)
  await page.evaluate(() => sessionStorage.removeItem('checked'))
  await page.reload()
  await expect(page.locator('.launch')).toBeVisible()
  await page.waitForTimeout(1200)
  expect(await page.evaluate(() => sessionStorage.getItem('checked'))).toBeNull()
})
test('旧书独有词条跨复习和重新加载保留释义，导入内容始终按纯文本显示', async ({ page }) => {
  const name = 'obsolete <span>word</span>'
  const word = { name, trans: ['n. 旧词 <strong>标记</strong>'] }
  const data = {
    ...fixture,
    due: { '0-3100': { word, interval: 1, at: 1 } },
    fuzzy: { 'w:test': { key: '0-3100', word } },
    saved: {},
  }
  await page.goto('/')
  await backup(page)
  const file = {
    format: 'Wordleaf',
    version: 1,
    books: ['CET4_T'],
    exportedAt: '2026-01-02T00:00:00Z',
    progress: data,
  }
  await page.locator('input[type=file]').setInputFiles({
    name: 'v1.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(file)),
  })
  await button(page, '确认恢复').click()
  await button(page, '模糊单词').click()
  await expect(page.locator('.word-label b')).toHaveText(name)
  await expect(page.locator('.word-label b span')).toHaveCount(0)
  await button(page, '专项复习').click()
  await button(page, '点击查看释义').click()
  await expect(page.locator('.meaning')).toContainText('旧词 <strong>标记</strong>')
  await button(page, '下一个').click()
  await page.reload()
  await button(page, '上一个单词').click()
  await expect(page.locator('.meaning')).toContainText('旧词 <strong>标记</strong>')
  expect((await local(page)).due['0-3100'].word).toEqual(word)
})
