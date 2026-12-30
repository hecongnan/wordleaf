import { batch, signal } from '@preact/signals'
import type { Grade } from 'ts-fsrs'
import { books } from './data/catalog'
import {
  dateKey,
  emptyProgress,
  type Progress,
  type Preferences,
  type Entry,
  type StudyItem,
  type SessionKind,
  wordId,
} from './data/model'
import { loadBook } from './data/library'
import { ProgressStore, android } from './platform/storage'
import { speak, stopSpeaking } from './platform/audio'
import {
  activateSession,
  addMark,
  advance,
  alignDaily,
  dayStats,
  learningPlan,
  postponeCurrent,
  nextAction,
  previous,
  pruneFuzzySession,
  removeMarks,
  resume,
  sessionFor,
  startSession,
  syncSessionDay,
  type NextAction,
  type StartOptions,
} from './learning/session'
import { setupSchedule } from './learning/schedule'

export const pages = {
  home: '今日学习',
  review: '复习计划',
  books: '词书架',
  fuzzy: '模糊单词',
  stats: '学习统计',
  search: '搜索单词',
  study: '背词',
}
export type Page = keyof typeof pages
export type Panel =
  | 'menu'
  | 'settings'
  | 'backup'
  | 'about'
  | 'goal'
  | 'duration'
  | 'history'
  | 'help'
  | 'legacy'
  | 'timeUp'
  | { book: number; shelf?: readonly number[] }
  | { word: Entry; update?: (result: Entry) => void }
  | { restart: number }
  | { replace: StartOptions }

const readPage = (): Page => {
  const name = location.hash.slice(1)
  if (name === 'saved') return 'fuzzy'
  return Object.prototype.hasOwnProperty.call(pages, name) ? (name as Page) : 'home'
}
export const page = signal<Page>('home')
export const panel = signal<Panel | null>(null)
export const progress = signal(emptyProgress())
export const busy = signal(false)
export const storage = new ProgressStore()
export const storageWarning = signal('')
export const tick = signal(Date.now())
export const searchQuery = signal('')
export const transition = signal<'forward' | 'back' | 'reveal' | 'enter'>('enter')
type NoticeOptions = {
  sparkle?: boolean
  untilNextCard?: boolean
  undo?: () => boolean
  undone?: boolean
  ms?: number
}
type Notice = NoticeOptions & { message: string; expires: number }
export const notice = signal<Notice | null>(null)

let timer = 0
export function notify(message: string, options: NoticeOptions = {}) {
  const ms = options.ms ?? (options.undo ? 6000 : 3200)
  clearTimeout(timer)
  notice.value = { ...options, message, expires: performance.now() + ms }
  timer = window.setTimeout(() => {
    notice.value = null
  }, ms)
}
export function undoNotice() {
  const msg = notice.peek()
  if (msg?.undo && performance.now() < msg.expires && msg.undo()) {
    changed(!!msg.untilNextCard)
    notify('已撤销', { undone: true })
  }
}
function clearCardNotice() {
  if (notice.peek()?.untilNextCard) notice.value = null
}
export function report(error: unknown) {
  notify(error instanceof Error ? error.message : '操作失败，请重试。')
}
export function voice(
  text: string,
  accent = progress.peek().settings.accent,
  onError: (message: string) => void = notify,
) {
  const rate = progress.peek().settings.slowSpeech ? 0.72 : 0.93
  speak(text, accent, onError, rate).catch(() => onError('发音暂时不可用。'))
}

let saveTimer = 0
let saveDeadline = 0
function save() {
  clearTimeout(saveTimer)
  saveTimer = 0
  const st = progress.peek()
  try {
    storage
      .save(st)
      .then(() => {
        storageWarning.value = ''
      })
      .catch((e) => {
        storageWarning.value = e.message
      })
  } catch (error) {
    storageWarning.value = String(error)
  }
}
export function changed(immediate = false) {
  const st = progress.peek()
  st.revision++
  progress.value = { ...st }
  if (immediate) return save()
  // The Android bridge waits for disk. Let rapid flips settle before writing,
  // but keep saving during a continuous run. Page hide and exit still flush.
  const now = performance.now()
  if (!saveTimer) {
    // Keep the first local snapshot prompt, even if input continues.
    saveDeadline = now + (st.revision === 1 ? 300 : 900)
  } else {
    if (now >= saveDeadline) return
    clearTimeout(saveTimer)
  }
  saveTimer = window.setTimeout(save, Math.min(300, saveDeadline - now))
}
export function configure(settings: Partial<Preferences>) {
  const st = progress.peek()
  if (settings.listening !== undefined && st.session) delete st.session.readInstead
  Object.assign(st.settings, settings)
  changed(true)
}

export function readThisGroup() {
  const session = progress.peek().session
  if (!session || expireSession()) return
  stopSpeaking()
  session.readInstead = true
  changed()
}

export async function changeGoal(goal: number) {
  if (busy.peek()) return
  expireSession()
  const st = progress.peek()
  const daily = sessionFor(st, 'daily')
  const studying = daily && daily === st.session && page.peek() === 'study'
  // Study already has this book in memory. On the home screen wait until resume.
  const words = studying ? (await loadBook(daily.book)).words : undefined
  if (st !== progress.peek()) return
  st.goal = goal
  const reached = (st.days[dateKey()] || 0) >= goal
  if (daily && reached) {
    if (daily === st.session) delete st.session
    else if (st.paused) delete st.paused.daily
  } else if (daily) {
    if (!daily.plan && daily.items.every((e) => e.kind === 'learn' || e.kind === 'past'))
      daily.plan = 'daily'
    if (words) alignDaily(st, daily, words)
  }
  changed(true)
  panel.value = null
  if (studying && reached) navigate('home', true)
  notify(reached ? '今日目标已达成' : '每日目标已设为 ' + goal + ' 词')
}
export async function importProgress(next: Progress, undo = false) {
  if (busy.peek()) return
  busy.value = true
  try {
    clearTimeout(saveTimer)
    saveTimer = 0
    syncSessionDay(next)
    await storage.replace(progress.peek(), next, undo)
    progress.value = next
    storageWarning.value = ''
    notice.value = null
    searchQuery.value = ''
    navigate('home', true)
    notify('学习记录已恢复')
  } catch (error) {
    save()
    throw error
  } finally {
    busy.value = false
  }
}

let activeSince = 0
export const secondsLeft = signal(0)

function expireSession(now = new Date()) {
  const st = progress.peek()
  const before = st.session
  if (!syncSessionDay(st, now)) return false
  const expired = !!before && !st.session
  changed()
  if (expired) {
    activeSince = 0
    secondsLeft.value = 0
    notice.value = null
    const open = panel.peek()
    if (open && typeof open === 'object' && 'replace' in open) panel.value = null
    if (page.peek() === 'study') {
      navigate('home', true)
      notify('新的一天开始了，已保留词书进度')
    }
  }
  return expired
}

export function refreshTime() {
  const now = new Date()
  expireSession(now)
  tick.value = +now
}

export function studyClock() {
  if (expireSession()) return
  const s = progress.peek().session
  if (!s || page.peek() !== 'study' || s.completed === s.items.length) return
  if (panel.peek() || document.hidden) {
    activeSince = 0
    return
  }
  if (!activeSince) activeSince = Date.now()
  if (trackTime() && s.elapsed % 15 === 0) changed()
  if (!s.targetMinutes) return
  secondsLeft.value = Math.max(0, s.targetMinutes * 60 - s.elapsed)
  if (!secondsLeft.value) {
    s.plan = 'timed'
    delete s.targetMinutes
    activeSince = 0
    changed(true)
    panel.value = 'timeUp'
  }
}
function trackTime() {
  const st = progress.peek()
  const session = st.session
  const now = Date.now()
  if (activeSince && session && page.peek() === 'study' && session.completed < session.items.length) {
    const seconds = Math.max(0, Math.min(90, Math.floor((now - activeSince) / 1000)))
    if (seconds) {
      session.elapsed += seconds
      dayStats(st, now).seconds += seconds
      activeSince = now - ((now - activeSince) % 1000)
      return true
    }
  }
  return false
}
function flush() {
  if (trackTime()) changed()
  const st = progress.peek()
  try {
    storage.flush(st)
  } catch (error) {
    storageWarning.value = String(error)
  }
}
function showPage(target: Page) {
  if (page.peek() === 'study' && target !== 'study') {
    if (trackTime()) changed()
    const st = progress.peek()
    const before = st.session
    if (before?.mode === 'fuzzy') pruneFuzzySession(st)
    if (before !== st.session) changed()
    activeSince = 0
    save()
  }
  batch(() => {
    stopSpeaking()
    page.value = target
    panel.value = null
    notice.value = null
    refreshTime()
  })
  document.title = '词叶 · ' + pages[target]
}
export function navigate(target: Page, replace = false, view?: Record<string, string>) {
  const current = page.peek()
  if (target === current || replace) {
    // Switching groups on the same study route keeps the original exit path.
    const state = target === current ? history.state : { from: history.state?.from }
    history.replaceState(state, '', '#' + target)
  } else {
    if (window.scrollY !== (history.state?.scrollY ?? 0))
      history.replaceState({ ...history.state, scrollY: window.scrollY }, '')
    history.pushState({ from: current, view }, '', '#' + target)
  }
  showPage(target)
}
export function exitStudy() {
  const from = history.state?.from
  if (from && from !== 'study') history.back()
  else navigate('home', true)
}
export function back() {
  if (panel.peek()) {
    panel.value = null
    return true
  }
  if (page.peek() === 'study') {
    exitStudy()
    return true
  }
  if (page.peek() !== 'home') {
    if (history.state?.from) history.back()
    else navigate('home', true)
    return true
  }
  return false
}

export function startNext(action: NextAction) {
  if (panel.peek() || busy.peek()) return
  // A backgrounded WebView may receive the first tap before its midnight timer.
  if (dateKey(new Date(tick.peek())) !== dateKey()) {
    refreshTime()
    action = nextAction(progress.peek()).action
  }
  if (action === 'books') navigate('books', page.peek() === 'study')
  else if (action === 'resume') void launch()
  else if (action === 'review') void launch({ mode: 'review' })
  else void launch({ mode: 'learn', count: action === 'extra' ? 10 : undefined })
}

export async function launch(request?: StartOptions | { resume: SessionKind }, confirmed = false) {
  if (busy.peek()) return
  const prior = progress.peek().session
  if (expireSession() && !request && prior) {
    if (prior.mode !== 'learn') return
    request = { mode: 'learn' }
  }
  const st = progress.peek()
  let session = st.session
  let restart = false
  const today = dateKey()
  if (request && 'resume' in request) session = sessionFor(st, request.resume, today)
  else if (request) {
    const kind = request.mode === 'learn' ? learningPlan(st, request, today) : request.mode
    const existing = sessionFor(st, kind, today)
    const sameBook = request.mode !== 'learn' || existing?.book === (request.book ?? st.selected)
    restart = !!request.restart
    const replace = !sameBook || restart || !!request.minutes || !!request.ids
    if (existing && replace && !confirmed) {
      panel.value = { replace: request }
      return
    }
    session = replace ? undefined : existing
  }
  busy.value = true
  try {
    if (session) await resume(st, session)
    else if (request && 'mode' in request) session = await startSession(st, request)
    else return
    if (st !== progress.peek()) return
    if (dateKey() !== today) {
      refreshTime()
      return
    }
    activateSession(st, session, restart)
    activeSince = Date.now()
    secondsLeft.value = Math.max(0, (session.targetMinutes ?? 0) * 60 - session.elapsed)
    transition.value = 'enter'
    changed()
    navigate('study', page.peek() === 'study')
  } catch (error) {
    report(error)
  } finally {
    busy.value = false
  }
}

export function chooseBook(book: number) {
  const st = progress.peek()
  if ((st.cursor[book] || 0) >= books[book].total) panel.value = { restart: book }
  else void launch({ mode: 'learn', book })
}
export function step(grade?: Grade, skip = false) {
  if (expireSession()) return
  const st = progress.peek()
  if (!st.session || busy.peek()) return
  trackTime()
  clearCardNotice()
  if (skip) st.session.revealed = true
  const action = advance(st, grade)
  if (action === 'rate') {
    notify('请选择这次的回忆感受')
    if (skip) changed()
    return
  }
  if (action === 'end') return
  if (action !== 'revealed') stopSpeaking()
  transition.value = action === 'revealed' ? 'reveal' : 'forward'
  changed(st.session.position === st.session.items.length)
}
export function postponeWord() {
  if (expireSession()) return
  const st = progress.peek()
  if (!st.session || busy.peek()) return
  trackTime()
  const undo = postponeCurrent(st)
  if (!undo) return notify('该词暂时无法延后，请继续正常学习。')
  stopSpeaking()
  transition.value = 'forward'
  changed(st.session.position === st.session.items.length)
  notify('已延后 90 天复习', {
    untilNextCard: true,
    undo: () => {
      if (expireSession() || !undo(progress.peek())) return false
      stopSpeaking()
      transition.value = 'back'
      activeSince = Date.now()
      return true
    },
  })
}
export async function goPrevious() {
  const s = progress.peek().session
  if (!s || busy.peek()) return
  trackTime()
  const words = !s.position && s.start ? (await loadBook(s.book)).words : undefined
  if (s !== progress.peek().session || !previous(s, words)) return
  stopSpeaking()
  clearCardNotice()
  transition.value = 'back'
  changed()
}
export function jumpTo(index: number) {
  const s = progress.peek().session
  if (!s || index < 0 || index > s.completed || index >= s.items.length) return
  trackTime()
  stopSpeaking()
  clearCardNotice()
  transition.value = index < s.position ? 'back' : 'forward'
  s.position = index
  s.revealed = index < s.completed
  panel.value = null
  changed()
}
export function mark(entry: Entry, item?: StudyItem) {
  const st = progress.peek()
  const undo = addMark(st, entry, item)
  if (!undo) {
    notify('已在模糊单词中')
    return
  }
  changed()
  notify('已加入模糊单词', { undo, sparkle: true, ms: item ? 3000 : 6000 })
}
export function remove(ids: string[]) {
  const undo = removeMarks(progress.peek(), ids, page.peek() === 'study')
  changed()
  notify(ids.length === 1 ? '已移出模糊单词' : '已移出 ' + ids.length + ' 个单词', {
    undo: () => undo(progress.peek()),
  })
}
export function toggleMark(entry: Entry, item: StudyItem) {
  const id = wordId(entry.key, entry.word.name)
  if (progress.peek().fuzzy[id]) remove([id])
  else mark(entry, item)
}

export async function initialize() {
  const [st] = await Promise.all([storage.load(), setupSchedule()])
  progress.value = st
  storageWarning.value = storage.warning
  expireSession()
  history.scrollRestoration = 'manual'
  window.Wordleaf = Object.freeze({ back, flush })
  window.addEventListener('pagehide', flush)
  window.addEventListener('hashchange', () => {
    const destination = readPage()
    if (destination === 'study' && progress.peek().session && page.peek() !== 'study') void launch()
    else if (destination === 'study') navigate('home', true)
    else showPage(destination)
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      flush()
      activeSince = 0
      stopSpeaking()
    } else {
      refreshTime()
      if (page.peek() === 'study') activeSince = Date.now()
    }
  })
  if (readPage() === 'study' && st.session) {
    try {
      await resume(st, st.session)
      if (expireSession() || !st.session) navigate('home', true)
      else {
        activeSince = Date.now()
        showPage('study')
      }
    } catch (e) {
      navigate('home', true)
      report(e)
    }
  } else if (readPage() === 'study') navigate('home', true)
  else showPage(readPage())
  if (android && st.settings.checkUpdates) {
    window.setTimeout(() => {
      if (progress.peek().settings.checkUpdates) android?.autoUpdate?.()
    }, 1000)
  }
}
