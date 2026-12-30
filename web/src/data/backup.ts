import { z } from 'zod'
import {
  emptyProgress,
  fullWord,
  localKey,
  memorySchema,
  normalize,
  onlineQuery,
  preferences,
  sessionKind,
  sessionKinds,
  sessionSchema,
  wordId,
  wordSchema,
  type Progress,
  type WordRef,
} from './model'
import { books } from './catalog'
import migration from './migration.json'

export const maxBytes = 32 * 1024 * 1024
const current = books.map((b) => b.id)
const changes: Record<string, { removed: Record<string, number>; renamed: Record<string, string> }> =
  migration
const invalid = '学习记录格式无效，已保留本机数据。'
const int = (n: unknown, max = Number.MAX_SAFE_INTEGER): n is number =>
  typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= max
const validTime = (n: unknown): n is number => int(n, 8640000000000000)
const day = /^\d{4}-\d\d-\d\d$/
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)
const has = (obj: object, key: string) => Object.prototype.hasOwnProperty.call(obj, key)
const format = z.object({
  format: z.literal('Wordleaf'),
  version: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  books: z.array(z.string()).min(1).max(books.length),
  exportedAt: z.string(),
  progress: z.unknown(),
})

function readWord(raw: unknown, compact: boolean) {
  const result = wordSchema.safeParse(raw)
  if (result.success && (compact || fullWord(result.data))) return result.data
}

export function clean(
  data: unknown,
  opts: {
    source?: string[]
    compact?: boolean
    salvage?: boolean
    importing?: boolean
  } = {},
): Progress {
  if (!object(data) || (data.schema !== undefined && data.schema !== 3)) throw Error(invalid)
  const { source = current, compact = true, salvage = false, importing = false } = opts
  const result = emptyProgress()
  function check(value: unknown) {
    if (!value && !salvage) throw Error(invalid)
    return !!value
  }
  const index = (i: unknown) => (int(i, source.length - 1) ? current.indexOf(source[i]) : -1)
  const selected = index(data.selected)
  if (check(selected >= 0)) result.selected = selected
  if (int(data.goal, 200) && data.goal) result.goal = data.goal
  else check(false)
  check(data.catalogRevision === undefined || data.catalogRevision === 0 || data.catalogRevision === 1)
  result.chosen = data.chosen !== false
  if (int(data.revision) && !importing) result.revision = data.revision
  const legacy = data.catalogRevision !== 1
  const migrationFor = (book: number) => (legacy ? changes[books[book].id] : undefined)

  function adjusted(book: number, n: number) {
    const removed = migrationFor(book)?.removed
    return removed ? n - Object.keys(removed).filter((old) => Number(old) < n).length : n
  }
  function reference(key: unknown, word: WordRef, online = true): string | undefined {
    if (typeof key !== 'string') return
    const head = normalize(word.name)
    if (online && fullWord(word) && onlineQuery.test(head) && normalize(key) === 'api:' + head) {
      word.online = true
      return 'api:' + head
    }
    const ids = /^(0|[1-9]\d*)-(0|[1-9]\d*)$/.exec(key)
    if (!ids || !int(+ids[2], 100000)) return
    const book = index(+ids[1])
    if (book < 0) return
    const old = migrationFor(book)
    if (old && has(old.renamed, word.name)) word.name = old.renamed[word.name]
    const next = book + '-' + (old?.removed[ids[2]] ?? adjusted(book, +ids[2]))
    // Some v1 editions had longer lists. The headword resolves these on hydration.
    if (localKey(next) || fullWord(word)) return next
  }

  function pairs(field: string, optional = false) {
    const value = dataRecord[field]
    if (optional && value === undefined) return []
    if (!object(value)) {
      check(false)
      return []
    }
    return Object.entries(value).filter(
      ([key]) => !['__proto__', 'prototype', 'constructor'].includes(key),
    )
  }
  const dataRecord = data
  for (const [key, n] of pairs('cursor')) {
    const book = /^(0|[1-9]\d*)$/.test(key) ? index(+key) : -1
    if (book < 0 || !int(n)) {
      check(false)
      continue
    }
    const cursor = adjusted(book, n)
    if (!importing) check(cursor <= books[book].total)
    result.cursor[book] = Math.min(cursor, books[book].total)
  }
  for (const [date, n] of pairs('days')) {
    if (day.test(date) && int(n)) result.days[date] = n
    else check(false)
  }
  for (const [date, record] of pairs('stats', true)) {
    if (day.test(date) && object(record) && int(record.reviews) && int(record.seconds)) {
      result.stats[date] = { reviews: record.reviews, seconds: record.seconds }
    } else check(false)
  }
  for (const [key, value] of pairs('saved', true)) {
    const word = readWord(value, false)
    const ref = word && reference(key, word, false)
    if (ref && word && fullWord(word)) result.saved[ref] = word
    else check(false)
  }
  for (const [key, value] of pairs('due')) {
    if (!object(value) || !int(value.interval, 90) || !validTime(value.at)) {
      check(false)
      continue
    }
    const word = readWord(value.word, compact)
    const ref = word && reference(key, word)
    if (!ref || !word) {
      check(false)
      continue
    }
    if (result.due[ref]?.at <= value.at) continue
    const memory = memorySchema.optional().safeParse(value.memory)
    check(memory.success)
    // In v2.1 a manual 90-day delay set streak to at least three without a
    // rating. Keep the deadline while removing streaks unsupported by reviews.
    const legacyDelay =
      value.interval === 90 &&
      value.postponed === undefined &&
      int(value.streak) &&
      value.streak >= 3 &&
      value.studiedAt !== memory.data?.lastReviewAt
    result.due[ref] = {
      word,
      interval: value.interval,
      at: value.at,
      memory: memory.data,
      studiedAt: validTime(value.studiedAt) ? value.studiedAt : undefined,
      streak:
        memory.data &&
        memory.data.rating >= 3 &&
        int(value.streak) &&
        value.streak <= memory.data.reps &&
        !legacyDelay
          ? value.streak
          : 0,
      ...(value.interval === 90 && typeof value.postponed === 'boolean'
        ? { postponed: value.postponed }
        : {}),
    }
  }
  for (const [key, value] of pairs('fuzzy', true)) {
    if (!object(value) || !/^(w|api|\d+):/.test(key)) {
      check(false)
      continue
    }
    const word = readWord(value.word, compact)
    const ref = word && reference(value.key, word)
    if (!ref || !word) {
      check(false)
      continue
    }
    result.fuzzy[wordId(ref, word.name)] = {
      word,
      key: ref,
      added: validTime(value.added) ? value.added : 0,
    }
  }
  for (const [key, n] of pairs('marks', true)) {
    const split = /^(\d+|api):(.{1,256})$/.exec(key)
    if (!split || !int(n)) {
      check(false)
      continue
    }
    const prefix = split[1] === 'api' ? 'api' : index(+split[1])
    if (prefix !== -1) result.marks[prefix + ':' + split[2]] = n
  }
  const settings = preferences.safeParse(data.settings ?? {})
  if (settings.success) result.settings = settings.data
  else check(false)
  function readSession(raw: unknown) {
    const parsed = sessionSchema.safeParse(raw)
    if (parsed.success) {
      const session = parsed.data
      session.book = index(session.book)
      const valid =
        session.book >= 0 &&
        session.items.every((item) => {
          const ref = reference(item.key, item.word)
          if (!ref) return false
          item.key = ref
          if (item.originalKey) item.originalKey = reference(item.originalKey, item.word)
          return item.kind !== 'learn' || (localKey(ref) && ref.startsWith(session.book + '-'))
        })
      if (!check(valid)) return
      // Recover the purpose of a dated 2.0.1 group when its original size
      // matches the goal. Leave older short or mixed groups intact.
      if (
        dataRecord.paused === undefined &&
        session.mode === 'learn' &&
        session.day &&
        !session.plan &&
        !session.targetMinutes
      ) {
        const done = result.days[session.day] || 0
        const left = session.items.length - session.completed
        const learned = session.items.filter(
          (item, i) => i < session.completed && item.kind === 'learn',
        ).length
        if (done - learned >= result.goal) session.plan = 'extra'
        else if (
          done + left === result.goal &&
          session.items.every((e) => e.kind === 'learn' || e.kind === 'past')
        )
          session.plan = 'daily'
      }
      return session
    } else check(false)
  }
  if (data.session !== undefined) result.session = readSession(data.session)
  if (object(data.paused)) {
    for (const kind of sessionKinds) {
      if (!has(data.paused, kind)) continue
      const paused = readSession(data.paused[kind])
      if (!paused || paused.completed === paused.items.length) continue
      if (
        !check(sessionKind(paused) === kind && (!result.session || sessionKind(result.session) !== kind))
      )
        continue
      result.paused ??= {}
      result.paused[kind] = paused
    }
  } else if (data.paused !== undefined) check(false)
  return result
}

export function checkedSize(text: string) {
  // UTF-8 uses at most three bytes per UTF-16 code unit. Avoid allocating a
  // second copy of the whole study history on every ordinary save.
  if (
    typeof text !== 'string' ||
    text.length > maxBytes ||
    (text.length * 3 > maxBytes && new TextEncoder().encode(text).length > maxBytes)
  ) {
    throw Error('文件超过 32 MB，无法处理。')
  }
  return text
}
export function encode(progress: Progress) {
  const { revision: _revision, ...data } = clean(progress)
  return checkedSize(
    JSON.stringify({
      format: 'Wordleaf',
      version: 3,
      books: current,
      exportedAt: new Date().toISOString(),
      progress: data,
    }),
  )
}

export function decode(text: string) {
  checkedSize(text)
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw Error('文件不是有效的 JSON。')
  }
  const parsed = format.safeParse(raw)
  if (!parsed.success) throw Error('无法识别备份格式或版本。')
  const file = parsed.data
  if (new Set(file.books).size !== file.books.length || file.books.some((id) => !current.includes(id))) {
    throw Error('备份中包含未知或重复的词书。')
  }
  if (!Number.isFinite(Date.parse(file.exportedAt))) throw Error('备份时间无效。')
  return {
    date: file.exportedAt,
    progress: clean(file.progress, { source: file.books, compact: file.version >= 2, importing: true }),
  }
}
