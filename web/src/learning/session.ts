import type { Grade } from 'ts-fsrs'
import { books } from '../data/catalog'
import {
  dateKey,
  normalize,
  wordId,
  type Due,
  type Entry,
  type Mode,
  type Progress,
  type Session,
  type StudyItem,
  type Word,
} from '../data/model'
import { hydrate, loadBook, storedWord } from '../data/library'
import { plan, schedule, shortReview } from './schedule'

export type StartOptions = {
  mode: Mode
  book?: number
  count?: number
  minutes?: number
  ids?: string[]
  mix?: boolean
  restart?: boolean
}

export function estimatedCount(st: Progress, minutes: number) {
  const history = Object.entries(st.stats)
    .filter(([, v]) => v.seconds > 0)
    .sort(([a], [b]) => b.localeCompare(a))
    .slice(0, 14)
  let total = 0,
    elapsed = 0
  for (const [date, v] of history) {
    total += (st.days[date] || 0) + v.reviews
    elapsed += v.seconds
  }
  const pace = total >= 5 ? Math.min(60, Math.max(4, elapsed / total)) : 12
  return Math.max(1, Math.round((minutes * 60) / pace))
}

export function nextAction(st: Progress, now = new Date()) {
  const session = st.session
  if (session && session.completed < session.items.length) {
    return { action: 'resume', label: session.mode === 'learn' ? '继续学习' : '继续复习' }
  }
  if (!st.chosen) return { action: 'books', label: '选择词书' }
  const count = Object.values(st.due).filter((item) => item.at <= +now).length
  const done = st.days[dateKey(now)] || 0
  const cursor = st.cursor[st.selected] || 0
  const finished = cursor >= books[st.selected].total
  const last = new Date(now)
  last.setDate(last.getDate() - 3)
  const cutoff = dateKey(last)
  const returning =
    (Object.keys(st.days).length > 0 || Object.keys(st.stats).length > 0) &&
    !Object.keys(st.days).some((day) => day > cutoff && st.days[day]) &&
    !Object.keys(st.stats).some((day) => day > cutoff && st.stats[day].reviews)
  if (count && (count >= 10 || done >= st.goal || finished)) {
    if (returning && count > 5) return { action: 'review', count: 5, label: '先复习 5 词' }
    return { action: 'review', label: '复习 ' + Math.min(count, 20) + ' 词' }
  }
  if (finished) return { action: 'books', label: '选择下一本' }
  if (returning && st.goal > 5 && cursor + 5 <= books[st.selected].total)
    return { action: 'learn', count: 5, label: '先学 5 词' }
  if (done >= st.goal)
    return { action: 'extra', label: '再学 ' + Math.min(10, books[st.selected].total - cursor) + ' 词' }
  return { action: 'learn', label: cursor ? '继续学习' : '开始学习' }
}

async function prepare(items: StudyItem[]) {
  const hydrated = await hydrate(items)
  for (const [i, entry] of hydrated.entries()) {
    const item = items[i]
    if (entry.key !== item.key) {
      item.originalKey = item.key
      item.key = entry.key
    }
    item.word = storedWord(item.key, entry.word)
  }
}

export async function resume(session: Session) {
  if (session.mode === 'learn') await loadBook(session.book)
  await prepare(session.items)
}

export async function startSession(
  st: Progress,
  options: StartOptions,
  now = new Date(),
): Promise<Session> {
  const { mode, book = st.selected, minutes, mix = false } = options
  const start = mode === 'learn' && !options.restart ? st.cursor[book] || 0 : 0
  const remaining = st.goal - (st.days[dateKey(now)] || 0)
  const count = options.count ?? (minutes ? estimatedCount(st, minutes) : remaining > 0 ? remaining : 10)
  const items: StudyItem[] = []
  if (mode === 'fuzzy') {
    const ids = options.ids ?? Object.keys(st.fuzzy)
    for (const id of ids) {
      const entry = st.fuzzy[id]
      if (entry) items.push({ key: entry.key, word: entry.word, kind: 'fuzzy' })
    }
  } else {
    const due = plan(st.due, now).groups[0]
    const limit =
      mode === 'review' ? (options.count ?? 20) : mix ? Math.min(5, Math.floor(count / 3)) : 0
    const reviews = due
      .slice(0, limit)
      .map(([key, d]): StudyItem => ({ key, word: d.word, kind: 'review' }))
    if (mode === 'review') items.push(...reviews)
    else {
      const { words } = await loadBook(book)
      const size = minutes ? count - reviews.length : count
      const end = Math.min(start + size, words.length)
      const distinct = reviews.filter((r) => {
        const [id, n] = r.key.split('-').map(Number)
        return id !== book || n < start || n >= end
      })
      for (let i = start; i < end; i++) {
        items.push({ key: book + '-' + i, word: { name: words[i].name }, kind: 'learn' })
        if ((i - start + 1) % 2 === 0 && distinct.length) items.push(distinct.shift()!)
      }
      items.push(...distinct)
    }
  }
  if (!items.length)
    throw Error(mode === 'learn' ? '本书已学完，请选择其他词书。' : '当前没有待复习的单词。')
  await prepare(items)
  return {
    mode,
    book,
    items,
    position: 0,
    completed: 0,
    revealed: false,
    start,
    elapsed: 0,
    targetMinutes: minutes,
  }
}

export function previous(s: Session, words?: Word[]) {
  if (s.position > 0) s.position--
  else if (s.start > 0 && words?.[s.start - 1]) {
    const index = --s.start
    s.items.unshift({ key: s.book + '-' + index, word: { name: words[index].name }, kind: 'past' })
    s.completed++
  } else return false
  s.revealed = true
  return true
}

export function dayStats(st: Progress, now: number) {
  return (st.stats[dateKey(new Date(now))] ??= { reviews: 0, seconds: 0 })
}

export function reviewTarget(st: Progress, item: StudyItem) {
  const same = (d?: Due) => !!d && normalize(d.word.name) === normalize(item.word.name)
  const current = st.due[item.key]
  const old = item.originalKey && st.due[item.originalKey]
  const prior = same(current) ? current : old && same(old) ? old : undefined
  const key = item.originalKey && current && !same(current) ? item.originalKey : item.key
  return { key, prior, occupied: !!st.due[key] && !same(st.due[key]) }
}

const pendingMarks = new WeakMap<StudyItem, { key: string; normal: Due; short: Due }>()

function record(st: Progress, s: Session, item: StudyItem, now: number, grade?: Grade) {
  const { key, prior, occupied } = reviewTarget(st, item)
  if (!occupied) {
    const normal = schedule(item, prior, now, grade)
    if (item.originalKey && item.originalKey !== key && prior && prior === st.due[item.originalKey]) {
      delete st.due[item.originalKey]
    }
    if (item.marked && !grade) {
      const short = shortReview(item, normal, prior, now)
      st.due[key] = short
      pendingMarks.set(item, { key, normal, short })
    } else st.due[key] = normal
  }
  if (item.kind === 'learn') {
    const today = dateKey(new Date(now))
    st.cursor[s.book] = Math.min(books[s.book].total, (st.cursor[s.book] || 0) + 1)
    st.days[today] = Math.min(Number.MAX_SAFE_INTEGER, (st.days[today] || 0) + 1)
  } else dayStats(st, now).reviews++
}

export function advance(st: Progress, grade?: Grade, now = Date.now()) {
  const s = st.session
  const item = s?.items[s.position]
  if (!s || !item) return 'end'
  if (!s.revealed) {
    s.revealed = true
    return 'revealed'
  }
  const fresh = s.position === s.completed
  if (fresh && st.settings.precise && !grade) return 'rate'
  if (fresh) record(st, s, item, now, grade)
  s.position++
  s.completed = Math.max(s.completed, s.position)
  s.revealed = false
  return fresh ? 'completed' : 'revisited'
}

export function addMark(st: Progress, entry: Entry, item?: StudyItem, now = Date.now()) {
  const { key, word } = entry
  const id = wordId(key, word.name)
  if (st.fuzzy[id]) return
  const mark = { key, word: storedWord(key, word), added: now }
  st.fuzzy[id] = mark
  st.marks[id] = (st.marks[id] || 0) + 1
  if (item) item.marked = true
  return () => {
    if (st.fuzzy[id] !== mark) return false
    delete st.fuzzy[id]
    if (--st.marks[id] <= 0) delete st.marks[id]
    if (item) {
      delete item.marked
      const change = pendingMarks.get(item)
      if (change && st.due[change.key] === change.short) st.due[change.key] = change.normal
      pendingMarks.delete(item)
    }
    return true
  }
}

// Keep reviewed history, but don't show deleted bookmarks when a paused set resumes.
export function pruneFuzzySession(st: Progress) {
  const s = st.session
  if (s?.mode !== 'fuzzy') return
  const items = s.items.filter((e, i) => i < s.completed || st.fuzzy[wordId(e.key, e.word.name)])
  if (items.length === s.items.length) return
  if (items.length === s.completed) delete st.session
  else st.session = { ...s, items, revealed: s.revealed && s.items[s.position] === items[s.position] }
}

export function removeMarks(st: Progress, ids: string[], inStudy = false) {
  const paused = st.session
  const order = Object.keys(st.fuzzy)
  const removed = ids.filter((id) => st.fuzzy[id]).map((id) => [id, st.fuzzy[id]] as const)
  const keys = new Set(ids)
  const marked = st.session?.items.filter((e) => e.marked && keys.has(wordId(e.key, e.word.name))) ?? []
  for (const [id] of removed) delete st.fuzzy[id]
  marked.forEach((e) => delete e.marked)
  if (!inStudy) pruneFuzzySession(st)
  const after = st.session
  return (current = st) => {
    // Imported marks can share a timestamp. Restore the previous tie order and
    // preserve any newer marks, including a word added again before undo.
    const restored: Progress['fuzzy'] = {}
    const saved = new Map(removed)
    for (const id of order) {
      const mark = current.fuzzy[id] ?? saved.get(id)
      if (mark) restored[id] = mark
    }
    current.fuzzy = { ...restored, ...current.fuzzy }
    if (paused && paused !== after && current.session === after) current.session = paused
    marked.forEach((e) => {
      e.marked = true
    })
    return true
  }
}
