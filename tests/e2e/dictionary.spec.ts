import { button, expect, local, overflow, phone, swipe, test, word } from './flows'

test('查词页可核对词书，词性、词组和例句分区显示', async ({ page }) => {
  const queries: string[] = []
  page.on('request', (r) => {
    if (r.url().startsWith('https://')) queries.push(r.url())
  })
  await page.goto('/')
  await expect(button(page, '搜索单词')).toBeVisible()
  await page.keyboard.press('Control+k')
  const input = page.getByRole('searchbox')
  await expect(input).toBeFocused()
  await input.fill('previous')
  await page.getByRole('button', { name: /^previous\b.*查看完整释义/ }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('释义来源').selectOption({ label: '新东方六级词汇（乱序版）' })
  await expect(dialog.locator('.pos')).toHaveText(['adj.', 'adv.'])
  await expect(dialog.locator('.senses')).not.toContainText('previous')
  await expect(dialog.locator('.related b')).toHaveText([
    'previous',
    'previous losses',
    'previous question',
  ])
  await expect(dialog.locator('.example strong')).toHaveText('previous')
  await dialog.getByRole('button', { name: '加入模糊单词 previous' }).click()
  await expect(dialog.getByText('已加入模糊单词', { exact: true })).toBeVisible()
  await dialog.getByText('撤销').click()
  await expect(dialog.getByRole('button', { name: '加入模糊单词 previous' })).toBeEnabled()
  await page.keyboard.press('Escape')
  await input.fill('costumes')
  await page.getByRole('button', { name: /^costume\b.*查看完整释义/ }).click()
  await dialog.getByLabel('释义来源').selectOption({ label: '新东方六级词汇（乱序版）' })
  await expect(dialog.locator('.meaning')).toHaveCount(2)
  await expect(dialog.locator('.related')).toHaveCount(3)
  await page.keyboard.press('Escape')
  await input.fill('遇见')
  await expect(page.locator('.search-row').first()).toBeVisible()
  await expect(page.locator('.online')).toHaveCount(0)
  await input.fill('前一个')
  const previous = page.getByRole('button', { name: /^previous\b.*查看完整释义/ })
  await expect(previous).toContainText('等 7 本词书')
  await expect(previous.locator('mark')).toHaveText('前一个')
  await previous.click()
  const sources = dialog.getByLabel('释义来源')
  await expect(sources.locator('option')).toHaveCount(7)
  await expect(sources.locator('option:checked')).toHaveText('新东方六级词汇（乱序版）')
  await expect(dialog.locator('.related mark')).toHaveText('前一个')
  await sources.selectOption({ label: '英语四级词汇' })
  await expect(dialog.locator('mark')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await input.fill('fiance')
  await page.getByRole('button', { name: /^fiance\b.*查看完整释义/ }).click()
  await expect(dialog.locator('.example strong')).toHaveText('fiancé')
  expect(queries).toEqual([])
})

test('在线查词显示机译，命中本地缓存，失败后可重试并恢复中文', async ({ page }) => {
  let requests = 0
  let quota = true
  await page.route('https://api.dictionaryapi.dev/**', async (route) => {
    requests++
    await route.fulfill({
      json: [
        {
          phonetic: '/zɪf/',
          meanings: [
            {
              partOfSpeech: 'noun',
              definitions: [{ definition: 'A small cloud.', example: 'A ziff hovered.' }],
            },
          ],
        },
      ],
    })
  })
  await page.route('https://api.mymemory.translated.net/**', async (route) => {
    const url = new URL(route.request().url())
    expect(url.searchParams.get('q')).toBe('A small cloud.')
    expect(url.searchParams.get('langpair')).toBe('en|zh-CN')
    await route.fulfill({
      json: {
        responseStatus: quota ? 429 : 200,
        quotaFinished: quota,
        responseData: { translatedText: '一小片云。' },
      },
    })
  })
  await page.goto('/#search')
  const search = page.getByRole('searchbox')
  await search.fill('ziff')
  await button(page, '在线查词').click()
  await expect(page.locator('.translation-note')).toBeVisible()
  await page.getByRole('button', { name: /^ziff\b.*查看完整释义/ }).click()
  quota = false
  await button(page, '重试翻译释义').click()
  await expect(page.locator('.meaning')).toContainText('一小片云')
  await page.locator('summary').filter({ hasText: '英文原义' }).click()
  await expect(page.locator('.word-detail')).toContainText('A small cloud')
  await page.getByRole('dialog').getByRole('button', { name: '加入模糊单词 ziff' }).click()
  await page.keyboard.press('Escape')
  await expect(page.locator('.search-row .gloss')).toContainText('一小片云')
  await page.reload()
  await expect(page.locator('.recent-box')).toContainText('ziff')
  await search.fill('ziff')
  await button(page, '在线查词').click()
  await expect(page.locator('.gloss')).toContainText('一小片云')
  expect(requests).toBe(1)
  await button(page, '模糊单词').click()
  await expect(search).toHaveCount(0)
  await expect(page.locator('.gloss')).toContainText('一小片云')
  await button(page, '专项复习').click()
  await expect(word(page)).toHaveText('ziff')
  await page.locator('#sheet').click()
  await expect(page.locator('.meaning')).toContainText('一小片云')
  await page.locator('#sheet').click()
  await expect(page.getByRole('heading', { name: '本组学习完成' })).toBeVisible()
  await expect.poll(async () => (await local(page)).due['api:ziff']?.studiedAt).toBeTruthy()
  const state = await local(page)
  expect(Object.keys(state.fuzzy)).toEqual(['api:ziff'])
  expect(state.cursor).toEqual({})
  expect(state.due['api:ziff'].studiedAt).toBeTruthy()
})

test('在线失败时本地结果仍然可以打开，取消旧请求不会串词', async ({ page }) => {
  await page.route('https://api.dictionaryapi.dev/**', (r) => r.fulfill({ status: 404, json: {} }))
  await page.goto('/#search')
  await page.getByRole('searchbox').fill('cancel')
  await expect(page.getByRole('button', { name: /^cancel\b.*查看完整释义/ })).toBeVisible()
  await button(page, '在线查词').click()
  await expect(page.getByText(/在线词典未收录/)).toBeVisible()
  await page.getByRole('button', { name: /^cancel\b.*查看完整释义/ }).click()
  await expect(page.locator('.senses')).toContainText('取消')
  await page.keyboard.press('Escape')
  await page.route('https://api.dictionaryapi.dev/**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 380))
    await route.fulfill({
      json: [{ meanings: [{ definitions: [{ definition: '不会显示的旧释义' }] }] }],
    })
  })
  await button(page, '重新查询').click()
  await page.getByRole('searchbox').fill('explosive')
  await expect(page.getByRole('button', { name: /^explosive\b.*查看完整释义/ })).toBeVisible()
  await page.waitForTimeout(500)
  await expect(page.getByText('不会显示的旧释义')).toHaveCount(0)
})

test.describe('模糊单词', () => {
  test.use(phone)
  test('左滑、批量移出、撤销和暂停的专项复习相互衔接', async ({ page }) => {
    await page.goto('/#search')
    for (const term of ['cancel', 'previous', 'costume']) {
      await page.getByRole('searchbox').fill(term)
      await button(page, '加入模糊单词 ' + term).tap()
    }
    await button(page, '导航菜单').tap()
    await button(page, '模糊单词').tap()
    await expect(page.locator('.word-row')).toHaveCount(3)
    await overflow(page)
    await button(page, '批量管理').tap()
    await page.getByLabel('选择 previous').check()
    await page.getByLabel('选择 costume').check()
    await button(page, '移出').tap()
    await expect(page.locator('.word-row')).toHaveCount(1)
    await button(page, '撤销').tap()
    await expect(page.locator('.word-row')).toHaveCount(3)
    await button(page, '专项复习').tap()
    const current = await word(page).innerText()
    await button(page, '退出背词').tap()
    await button(page, '移出 ' + current).tap()
    await button(page, '继续复习').tap()
    await expect(word(page)).not.toHaveText(current)
    await page.touchscreen.tap(197, 381)
    await expect(page.locator('#sheet .definition')).toBeVisible()
    await page.touchscreen.tap(197, 381)
    await expect(page.locator('#sheet .definition')).toHaveCount(0)
    await expect(page.locator('.toast.visible')).toHaveCount(0)
    await button(page, '退出背词').tap()
    await expect(page.locator('.word-row')).toHaveCount(2)
    const row = (await page.locator('.word-row').first().boundingBox())!
    const y = row.y + row.height / 2
    await page.mouse.move(row.x + 172, y)
    await page.mouse.down()
    await page.mouse.move(row.x + 23, y, { steps: 4 })
    await page.mouse.up()
    await expect(page.locator('.word-row')).toHaveCount(1)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await button(page, '撤销').tap()
    await expect(page.locator('.word-row')).toHaveCount(2)
    const cdp = await page.context().newCDPSession(page)
    await swipe(cdp, row.x + 172, row.x + 23, y)
    await expect(page.locator('.word-row')).toHaveCount(1)
    await button(page, '撤销').tap()
    await expect(page.locator('.word-row')).toHaveCount(2)
    await expect.poll(async () => Object.keys((await local(page)).fuzzy).length).toBe(2)
  })
})
test('网络切换导致一次断线后自动重试中文释义', async ({ page }) => {
  let attempts = 0
  await page.route('https://api.dictionaryapi.dev/**', (route) =>
    route.fulfill({
      json: [{ meanings: [{ partOfSpeech: 'noun', definitions: [{ definition: 'A cloud.' }] }] }],
    }),
  )
  await page.route('https://api.mymemory.translated.net/**', (route) => {
    attempts++
    if (attempts === 1) return route.abort('connectionreset')
    return route.fulfill({
      json: { responseStatus: 200, quotaFinished: false, responseData: { translatedText: '一片云。' } },
    })
  })
  await page.goto('/#search')
  await page.getByRole('searchbox').fill('ziff')
  await button(page, '在线查词').click()
  await expect(page.locator('.gloss')).toHaveText('n. 一片云。')
  expect(attempts).toBe(2)
})
test('单本词书加载失败不影响其他结果，重试可补齐版本', async ({ page }) => {
  await page.route('**/XDF_CET6_Luan.json', (route) => route.fulfill({ status: 503, body: '' }))
  await page.goto('/#search')
  await page.getByRole('searchbox').fill('previous')
  await expect(page.getByText(/1 本词书加载失败/)).toBeVisible()
  await expect(page.locator('.word-label').first()).toContainText('等 6 本词书')
  await page.unroute('**/XDF_CET6_Luan.json')
  await button(page, '重试').click()
  await expect(page.locator('.word-label').first()).toContainText('等 7 本词书')
})
