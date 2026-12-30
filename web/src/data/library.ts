import { books } from './catalog'
import {
  bookOf,
  compact,
  fullWord,
  isOnline,
  normalize,
  type Entry,
  type Progress,
  type Word,
  type WordRef,
} from './model'
import { encode } from './backup'

type Book = { words: Word[]; heads: Map<string, number> }
const loaded = new Map<number, Book>()
const requests = new Map<number, Promise<Book>>()

async function read(index: number): Promise<Book> {
  const { id, total } = books[index]
  const inline = document.getElementById('dict-' + id)
  let words: Word[]
  if (inline) words = JSON.parse(inline.textContent || '[]')
  else {
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 12000)
    try {
      const response = await fetch(id + '.json', { signal: controller.signal })
      if (!response.ok) throw Error()
      words = await response.json()
    } catch {
      throw Error('未能打开词书，请检查网络后重试。')
    } finally {
      clearTimeout(timeout)
    }
  }
  if (!Array.isArray(words) || words.length !== total) throw Error('词书不完整，请重新下载词叶。')
  const book = { words, heads: new Map(words.map((word, i) => [normalize(word.name), i])) }
  loaded.set(index, book)
  inline?.remove()
  return book
}

export function loadBook(index: number) {
  const ready = loaded.get(index)
  if (ready) return Promise.resolve(ready)
  const pending = requests.get(index)
  if (pending) return pending
  const task = read(index).finally(() => requests.delete(index))
  requests.set(index, task)
  return task
}

export function resolveEntry(key: string, fallback: WordRef): Entry | undefined {
  if (!isOnline(key)) {
    const book = bookOf(key)
    const data = loaded.get(book)
    const n = data?.heads.get(normalize(fallback.name))
    if (data && n !== undefined) return { key: book + '-' + n, word: data.words[n] }
  }
  if (fullWord(fallback)) return { key, word: fallback }
}

// Old editions occasionally include words no longer found in today's book.
// Keep their supplied definitions so the next cold start can still resolve them.
export function storedWord(key: string, word: WordRef) {
  const ref = compact(key, word)
  return resolveEntry(key, ref) ? ref : word
}

export async function hydrate(items: { key: string; word: WordRef }[]) {
  const ids = new Set(items.filter((item) => !isOnline(item.key)).map((item) => bookOf(item.key)))
  await Promise.all(Array.from(ids, loadBook))
  return items.map((item) => {
    const entry = resolveEntry(item.key, item.word)
    if (!entry) throw Error('词书中未找到「' + item.word.name + '」，请核对备份。')
    return entry
  })
}

export async function portable(progress: Progress) {
  const copy: Progress = JSON.parse(JSON.stringify(progress))
  const due = Object.entries(copy.due)
  const entries = [...due.map(([key, d]) => ({ key, word: d.word })), ...Object.values(copy.fuzzy)]
  const words = await hydrate(entries)
  due.forEach(([, d], i) => {
    d.word = words[i].word
  })
  Object.values(copy.fuzzy).forEach((m, i) => {
    m.word = words[due.length + i].word
  })
  return encode(copy)
}

export async function compactBackup(progress: Progress) {
  const entries = [
    ...Object.entries(progress.due).map(([key, record]) => ({ key, record })),
    ...Object.values(progress.fuzzy).map((record) => ({ key: record.key, record })),
  ]
  const words = await hydrate(entries.map(({ key, record }) => ({ key, word: record.word })))
  entries.forEach(({ key, record }, i) => {
    if (words[i].key === key) record.word = storedWord(key, words[i].word)
  })
  for (const group of [progress.session, ...Object.values(progress.paused ?? {})]) {
    if (group) await hydrate(group.items)
  }
}

const irregular: Record<string, string> = {
  went: 'go',
  gone: 'go',
  was: 'be',
  were: 'be',
  is: 'be',
  are: 'be',
  been: 'be',
  had: 'have',
  has: 'have',
  did: 'do',
  done: 'do',
  got: 'get',
  gotten: 'get',
  made: 'make',
  took: 'take',
  taken: 'take',
  saw: 'see',
  seen: 'see',
  ate: 'eat',
  eaten: 'eat',
  wrote: 'write',
  written: 'write',
  bought: 'buy',
  brought: 'bring',
  thought: 'think',
  taught: 'teach',
  ran: 'run',
  children: 'child',
  men: 'man',
  women: 'woman',
  feet: 'foot',
  mice: 'mouse',
  better: 'good',
  best: 'good',
  worse: 'bad',
  worst: 'bad',
  knew: 'know',
  known: 'know',
}
export function lemmas(query: string) {
  const forms = new Set<string>()
  if (Object.prototype.hasOwnProperty.call(irregular, query)) forms.add(irregular[query])
  if (/(ies|ied)$/.test(query)) forms.add(query.slice(0, -3) + 'y')
  if (/s$/.test(query)) forms.add(query.slice(0, -1))
  if (/es$/.test(query)) forms.add(query.slice(0, -2))
  if (/(ing|ed|er|est)$/.test(query)) {
    const stem = query.replace(/(ing|ed|er|est)$/, '')
    if (/([^aeiou])\1$/.test(stem)) forms.add(stem.slice(0, -1))
    if (/i$/.test(stem)) forms.add(stem.slice(0, -1) + 'y')
    forms.add(stem)
    forms.add(stem + 'e')
  }
  return forms
}

export type SearchResult = Entry & { editions?: Entry[]; highlight?: string }

export function search(query: string, selected: number): SearchResult[] {
  const q = normalize(query)
  if (!q) return []
  const forms = lemmas(q)
  const result = new Map<string, SearchResult & { score: number }>()
  const order = [selected, ...books.map((_, i) => i).filter((i) => i !== selected)]
  const chinese = /[\u3400-\u9fff]/.test(q)
  for (const index of order) {
    const data = loaded.get(index)
    if (!data) continue
    const { words, heads } = data
    for (const [head, n] of heads) {
      if (result.has(head)) continue
      const word = words[n]
      let score = 0
      if (chinese) {
        const match = word.trans.find((line) => line.includes(q))
        if (!match) continue
        score = match.replace(/^[a-z./]+\s*/, '').startsWith(q) ? 1 : 2
      } else if (head !== q) {
        if (forms.has(head)) score = 1
        else if (head.startsWith(q)) score = 2
        else if (head.includes(q)) score = 3
        else continue
      }
      result.set(head, { word, key: index + '-' + n, score, highlight: chinese ? q : undefined })
    }
  }
  // A Chinese search can match only a later edition. Keep that definition first,
  // but let the reader switch to any other book containing the same headword.
  for (const [head, hit] of result) {
    const match = bookOf(hit.key)
    for (const index of order) {
      if (match === index) continue
      const data = loaded.get(index)
      const n = data?.heads.get(head)
      if (!data || n === undefined) continue
      const editions = (hit.editions ??= [{ word: hit.word, key: hit.key }])
      editions.push({ word: data.words[n], key: index + '-' + n })
    }
  }
  return [...result.values()].sort(
    (a, b) => a.score - b.score || a.word.name.length - b.word.name.length,
  )
}

function editDistance(a: string, b: string, limit: number) {
  if (Math.abs(a.length - b.length) > limit) return limit + 1
  const prev = new Array<number>(b.length + 1)
  const curr = new Array<number>(b.length + 1)
  for (let j = 0; j <= b.length; j++) prev[j] = j
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i
    let rowMin = i
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      const val = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost)
      curr[j] = val
      if (val < rowMin) rowMin = val
    }
    if (rowMin > limit) return limit + 1
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j]
  }
  return prev[b.length]
}

export function suggest(query: string, limit = 5): string[] {
  const q = normalize(query)
  if (!/^[a-z]{3,24}$/.test(q)) return []
  const maxDist = q.length >= 6 ? 2 : 1
  const best = new Map<string, number>()
  for (const data of loaded.values()) {
    for (const head of data.heads.keys()) {
      if (head === q || best.has(head) || head.includes(' ')) continue
      const d = editDistance(q, head, maxDist)
      if (d <= maxDist) best.set(head, d)
    }
  }
  return [...best.entries()]
    .sort((a, b) => a[1] - b[1] || Math.abs(a[0].length - q.length) - Math.abs(b[0].length - q.length))
    .slice(0, limit)
    .map(([word]) => word)
}
