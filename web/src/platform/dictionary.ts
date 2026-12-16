import { hasChinese, parseOnlineEntry, splitPosPrefix, translationPieces } from '../data/dictionary'
import { onlineQuery, type Word } from '../data/model'
import { database } from './storage'

async function request(url: string, signal: AbortSignal) {
  const controller = new AbortController()
  const abort = () => controller.abort()
  if (signal.aborted) abort()
  else signal.addEventListener('abort', abort, { once: true })
  const timer = setTimeout(abort, 7000)
  try {
    const send = () => fetch(url, { signal: controller.signal, credentials: 'omit', redirect: 'error' })
    let response: Response
    try {
      response = await send()
    } catch (error) {
      // One transient connection retry shares the original deadline. Don't retry
      // HTTP failures, quota responses or cancelled searches.
      if (!(error instanceof TypeError) || controller.signal.aborted) throw error
      await new Promise((resolve) => setTimeout(resolve, 250))
      if (controller.signal.aborted) throw error
      response = await send()
    }
    if (response.status === 404) return null
    if (!response.ok) throw Error('暂时无法连接在线词典。')
    return await response.json()
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', abort)
  }
}

async function translate(input: string, signal: AbortSignal) {
  const chunks = translationPieces(input)
  const parts = await Promise.all(
    chunks.map(async (q) => {
      const params = new URLSearchParams({ q, langpair: 'en|zh-CN' })
      const data = await request('https://api.mymemory.translated.net/get?' + params, signal)
      const value = data?.responseData?.translatedText
      if (Number(data?.responseStatus) !== 200 || data.quotaFinished || typeof value !== 'string') {
        throw Error('未取得中文译文。')
      }
      return value.trim()
    }),
  )
  const result = parts.join('')
  if (!hasChinese(result) || result.length > 16000) throw Error('未取得中文译文。')
  return result
}

export async function translateWord(word: Word, signal: AbortSignal) {
  const english = word.english || word.trans
  const selected = new Map<string, string>()
  for (const line of english) {
    const { prefix, body } = splitPosPrefix(line)
    if (!selected.has(prefix)) selected.set(prefix, body)
    if (selected.size === 3) break
  }
  const senses = await Promise.all(
    [...selected].map(async ([prefix, body]) => {
      const cn = await translate(body, signal).catch(() => '')
      return cn && (prefix ? prefix + ' ' + cn : cn)
    }),
  )
  const trans = senses.filter(Boolean)
  if (!trans.length) return word
  return { ...word, trans, english }
}
export async function lookup(query: string, signal: AbortSignal, retry = false) {
  if (!onlineQuery.test(query)) throw Error('请输入英文单词或短语。')
  const cached = await database.words.get(query).catch(() => undefined)
  if (!retry && cached && hasChinese(cached.word.trans[0])) return cached.word
  let word = cached?.word
  if (!word) {
    const raw = await request(
      'https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(query),
      signal,
    )
    word = parseOnlineEntry(query, raw) ?? undefined
    if (!word) throw Error('在线词典未收录这个词，请试试原形。')
  }
  if (!hasChinese(word.trans[0])) word = await translateWord(word, signal)
  if (signal.aborted) throw Error('已取消查询。')
  try {
    await database.words.put({ query, word, time: Date.now() })
    const overflow = await database.words.orderBy('time').reverse().offset(300).primaryKeys()
    if (overflow.length) await database.words.bulkDelete(overflow)
  } catch {
    /* Browsers in private mode may disallow this optional cache. */
  }
  return word
}
