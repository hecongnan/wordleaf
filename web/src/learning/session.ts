import { Rating, type Grade } from 'ts-fsrs'
import { books } from '../data/catalog'
import {
  dateKey,
  normalize,
  sessionKind,
  sessionKinds,
  wordId,
  type Due,
  type Entry,
  type Mode,
  type Progress,
  type Session,
  type SessionKind,
  type StudyItem,
  type Word,
} from '../data/model'
import { hydrate, loadBook, storedWord } from '../data/library'
import { schedule, shortReview } from './schedule'

export const reviewBatch = 20

// Date-only keys are compared as calendar days, independent of local clock changes.
// The exam itself and any final days reserved for revision do not add new words.
export function examPlan(
  remaining: number,
  learned: number,
  today: string,
  exam: string,
  reserve: number,
) {
  const days = (Date.parse(exam) - Date.parse(today)) / 86400000 - reserve
  if (!Number.isInteger(days) || days < 1 || remaining <= 0) return
  // A daily target may already have been exceeded today. In that case the
  // available capacity is (days - 1) * goal, with zero required today.
  const goal = Math.min(
    Math.ceil((remaining + learned) / days),
    days > 1 ? Math.ceil(remaining / (days - 1)) : Infinity,
  )
  return { days, goal }
}

export type StartOptions = {
  mode: Mode
  book?: number
  count?: number
  minutes?: number
  ids?: string[]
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

// Older v3 sessions have no date. A completed card is better evidence than
// activity in other groups. With no history, preserve the undated group once.
function legacyDay(st: Progress, session: Session) {
  for (let i = 0; i < session.completed; i++) {
    const item = session.items[i]
    if (item.kind === 'past') continue
    const time = reviewTarget(st, item).prior?.studiedAt
    if (time !== undefined) return dateKey(new Date(time))
  }
  return [...Object.keys(st.days), ...Object.keys(st.stats)].sort().pop()
}

export function syncSessionDay(st: Progress, now = new Date()) {
  if (!st.session && !st.paused) return false
  const today = dateKey(now)
  let changed = false
  function expired(s: Session) {
    if (s.day === today) return false
    changed = true
    if ((s.day ?? legacyDay(st, s) ?? today) !== today) return true
    s.day = today
    return false
  }
  if (st.session && expired(st.session)) delete st.session
  if (st.paused) {
    for (const kind of sessionKinds) {
      const s = st.paused[kind]
      if (s && expired(s)) delete st.paused[kind]
    }
    if (changed && !Object.keys(st.paused).length) delete st.paused
  }
  return changed
}

export function sessionFor(st: Progress, kind: SessionKind, today = dateKey()) {
  const s = st.session && sessionKind(st.session) === kind ? st.session : st.paused?.[kind]
  if (s && (!s.day || s.day === today) && s.completed < s.items.length) return s
}

export function learningPlan(st: Progress, options: StartOptions, day: string) {
  if (options.minutes) return 'timed'
  return options.count || st.days[day] >= st.goal ? 'extra' : 'daily'
}

// Move a group only after its words have loaded. Failed loads leave the old card intact.
export function activateSession(st: Progress, session: Session, restart = false) {
  const active = st.session
  const kind = sessionKind(session)
  if (active && active.completed < active.items.length && sessionKind(active) !== kind) {
    st.paused ??= {}
    st.paused[sessionKind(active)] = active
  }
  if (st.paused) {
    delete st.paused[kind]
    if (restart) {
      for (const key of sessionKinds) {
        const s = st.paused[key]
        if (s?.mode === 'learn' && s.book === session.book) delete st.paused[key]
      }
    }
    if (!Object.keys(st.paused).length) delete st.paused
  }
  if (session.mode === 'learn') {
    // A one-off timed exercise in a different book must not replace today's book.
    if (kind !== 'timed' || !st.chosen) st.selected = session.book
    st.chosen = true
    if (restart) st.cursor[session.book] = 0
  }
  st.session = session
}

export function dailyRemaining(st: Progress, now = new Date(), book = st.selected) {
  const left = st.goal - (st.days[dateKey(now)] || 0)
  return Math.max(0, Math.min(left, books[book].total - (st.cursor[book] || 0)))
}

export function bookActionLabel(st: Progress, book: number, now: Date) {
  if (st.cursor[book] >= books[book].total) return '重新学习'
  const today = dateKey(now)
  const started =
    sessionFor(st, 'daily', today)?.book === book || (book === st.selected && st.days[today] > 0)
  return started ? '继续学习' : '开始学习'
}

export type NextAction = 'learn' | 'resume' | 'books' | 'review' | 'extra'

export function nextAction(
  st: Progress,
  now = new Date(),
  due = Object.values(st.due).filter((item) => item.at <= +now).length,
): { action: NextAction; label: string } {
  const today = dateKey(now)
  const active = st.session
  if (st.chosen && dailyRemaining(st, now)) {
    const daily = sessionFor(st, 'daily', today)
    const action = daily && daily === active && daily.book === st.selected ? 'resume' : 'learn'
    return { action, label: bookActionLabel(st, st.selected, now) }
  }
  if (active && active.mode !== 'learn' && sessionFor(st, active.mode, today))
    return { action: 'resume', label: '继续复习' }
  if (!st.chosen) return { action: 'books', label: '选择词书' }
  const remaining = books[st.selected].total - (st.cursor[st.selected] || 0)
  const extra = sessionFor(st, 'extra', today)
  if (extra && extra.book === st.selected && remaining)
    return { action: extra === active ? 'resume' : 'extra', label: '继续学习' }
  if (sessionFor(st, 'review', today)) return { action: 'review', label: '继续复习' }
  if (due) return { action: 'review', label: '复习 ' + Math.min(due, reviewBatch) + ' 词' }
  if (remaining <= 0) return { action: 'books', label: '选择下一本' }
  return { action: 'extra', label: '再学 ' + Math.min(10, remaining) + ' 词' }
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

function newWord(book: number, index: number, word: Word): StudyItem {
  return { key: book + '-' + index, word: { name: word.name }, kind: 'learn' }
}

// A goal change or work in a different book affects only the unfinished tail.
export function alignDaily(st: Progress, s: Session, words: Word[], now = new Date()) {
  if (s.mode !== 'learn' || s.plan !== 'daily' || s.completed === s.items.length) return
  const start = st.cursor[s.book] || 0
  const count = dailyRemaining(st, now, s.book)
  if (!count) return
  const end = s.completed + count
  if (s.items.length > end) s.items.length = end
  for (let i = s.items.length; i < end; i++) {
    const index = start + i - s.completed
    s.items.push(newWord(s.book, index, words[index]))
  }
}

export async function resume(st: Progress, session: Session) {
  if (session.mode === 'learn') {
    const { words } = await loadBook(session.book)
    alignDaily(st, session, words)
  }
  await prepare(session.items)
}

export async function startSession(
  st: Progress,
  options: StartOptions,
  now = new Date(),
): Promise<Session> {
  const { mode, book = st.selected, minutes } = options
  const start = mode === 'learn' && !options.restart ? st.cursor[book] || 0 : 0
  const day = dateKey(now)
  const remaining = st.goal - (st.days[day] || 0)
  const count = options.count ?? (minutes ? estimatedCount(st, minutes) : remaining > 0 ? remaining : 10)
  const items: StudyItem[] = []
  if (mode === 'fuzzy') {
    const ids = options.ids ?? Object.keys(st.fuzzy)
    for (const id of ids) {
      const entry = st.fuzzy[id]
      if (entry) items.push({ key: entry.key, word: entry.word, kind: 'fuzzy' })
    }
  } else {
    const limit =
      mode === 'review'
        ? (options.count ?? reviewBatch)
        : minutes
          ? Math.min(5, Math.floor(count / 3))
          : 0
    const due = limit
      ? Object.entries(st.due)
          .filter(([, d]) => d.at <= +now)
          .sort((a, b) => a[1].at - b[1].at)
      : []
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
        items.push(newWord(book, i, words[i]))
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
    plan: mode === 'learn' ? learningPlan(st, options, day) : undefined,
    day,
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

// Timed groups can contain both new words and reviews. Consume an overlapping
// card only once, without touching the other group's clock or completed history.
function reconcilePaused(st: Progress, item: StudyItem) {
  const paused = st.paused
  if (!paused) return
  for (const kind of sessionKinds) {
    const s = paused[kind]
    if (!s || s.mode === 'fuzzy') continue
    const i = s.items.findIndex(
      (e, n) =>
        n >= s.completed &&
        e.key === item.key &&
        normalize(e.word.name) === normalize(item.word.name) &&
        (e.kind === 'review' || item.kind === 'learn'),
    )
    if (i < 0) continue
    if (s.items[i].marked) item.marked = true
    if (i === s.position) s.revealed = false
    if (kind === 'daily' && i === s.completed && s.items[i].kind === 'learn') {
      if (s.position === s.completed) s.position++
      s.completed++
    } else {
      s.items.splice(i, 1)
    }
    if (s.completed === s.items.length) delete paused[kind]
  }
  if (!Object.keys(paused).length) delete st.paused
}

function record(st: Progress, s: Session, item: StudyItem, now: number, grade?: Grade) {
  reconcilePaused(st, item)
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
  countCompletion(st, s, item, now)
}

function countCompletion(st: Progress, s: Session, item: StudyItem, now: number) {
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
  const effectiveGrade = grade ?? (fresh && st.settings.precise ? Rating.Good : undefined)
  if (fresh) record(st, s, item, now, effectiveGrade)
  s.position++
  s.completed = Math.max(s.completed, s.position)
  s.revealed = false
  return fresh ? 'completed' : 'revisited'
}

// Deferring is a scheduling choice, never evidence of recall. Keep the previous
// due entry and just the affected session state so undo also works at group end.
export function postponeCurrent(st: Progress, now = Date.now()) {
  const s = st.session
  const item = s?.items[s.position]
  if (!s || !item || !s.revealed || s.position !== s.completed) return
  const { key, prior, occupied } = reviewTarget(st, item)
  if (occupied) return
  const day = dateKey(new Date(now))
  const index = s.position
  const cursor = st.cursor[s.book]
  const learned = st.days[day]
  const reviewed = st.stats[day]?.reviews
  const paused = st.paused
  const original = item.originalKey
  const from = original && original !== key && prior && st.due[original] === prior ? original : key
  if (from !== key) delete st.due[from]
  if (paused) {
    st.paused = { ...paused }
    for (const kind of sessionKinds) {
      const other = paused[kind]
      if (other && other.mode !== 'fuzzy') st.paused[kind] = { ...other, items: other.items.slice() }
    }
  }
  reconcilePaused(st, { ...item })
  const deferred: Due = {
    word: item.word,
    interval: 90,
    at: now + 90 * 86400000,
    studiedAt: now,
    memory: prior?.memory,
    streak: prior?.streak ?? 0,
    postponed: true,
  }
  st.due[key] = deferred
  countCompletion(st, s, item, now)
  s.position++
  s.completed++
  s.revealed = false
  return (current: Progress) => {
    if (
      current.session !== s ||
      s.position !== index + 1 ||
      s.completed !== index + 1 ||
      s.revealed ||
      current.due[key] !== deferred
    )
      return false
    delete current.due[key]
    if (prior) current.due[from] = prior
    if (paused) current.paused = paused
    if (item.kind === 'learn') {
      if (cursor === undefined) delete current.cursor[s.book]
      else current.cursor[s.book] = cursor
      if (learned === undefined) delete current.days[day]
      else current.days[day] = learned
    } else {
      const stats = current.stats[day]
      stats.reviews = reviewed ?? 0
      if (reviewed === undefined && !stats.seconds) delete current.stats[day]
    }
    s.completed = s.position = index
    s.revealed = true
    return true
  }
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
  const s = st.session?.mode === 'fuzzy' ? st.session : st.paused?.fuzzy
  if (!s) return
  const items = s.items.filter((e, i) => i < s.completed || st.fuzzy[wordId(e.key, e.word.name)])
  if (items.length === s.items.length) return
  const next =
    items.length === s.completed
      ? undefined
      : { ...s, items, revealed: s.revealed && s.items[s.position] === items[s.position] }
  if (s === st.session) st.session = next
  else if (st.paused) {
    if (next) st.paused.fuzzy = next
    else delete st.paused.fuzzy
  }
}

export function removeMarks(st: Progress, ids: string[], inStudy = false) {
  const active = st.session?.mode === 'fuzzy'
  const paused = active ? st.session : st.paused?.fuzzy
  const order = Object.keys(st.fuzzy)
  const removed = ids.filter((id) => st.fuzzy[id]).map((id) => [id, st.fuzzy[id]] as const)
  const keys = new Set(ids)
  const marked = [st.session, ...Object.values(st.paused ?? {})].flatMap(
    (s) => s?.items.filter((e) => e.marked && keys.has(wordId(e.key, e.word.name))) ?? [],
  )
  for (const [id] of removed) delete st.fuzzy[id]
  marked.forEach((e) => delete e.marked)
  if (!inStudy || !active) pruneFuzzySession(st)
  const after = active ? st.session : st.paused?.fuzzy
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
    if (paused && paused !== after) {
      if (active && current.session === after) current.session = paused
      if (!active && current.paused && current.paused.fuzzy === after) current.paused.fuzzy = paused
    }
    marked.forEach((e) => {
      e.marked = true
    })
    return true
  }
}
