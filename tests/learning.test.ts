import { beforeAll, expect, test } from 'vitest'
import { Rating } from 'ts-fsrs'
import { dateKey, emptyProgress, type Progress, type StudyItem } from '../web/src/data/model'
import {
  activateSession,
  addMark,
  advance,
  estimatedCount,
  examPlan,
  nextAction,
  previous,
  postponeCurrent,
  removeMarks,
  sessionFor,
  syncSessionDay,
} from '../web/src/learning/session'
import {
  plan,
  reviewCounts,
  preview,
  recallEstimate,
  schedule,
  setupSchedule,
} from '../web/src/learning/schedule'
import { decode, encode } from '../web/src/data/backup'
import { reviewForecast, intervalBreakdown, heatmap } from '../web/src/learning/records'

beforeAll(setupSchedule)

test('备考目标按日历计算，扣除复习期，已超目标时不会多算今天', () => {
  const today = '2026-12-30'
  expect(examPlan(2396, 0, today, '2027-03-30', 14)).toEqual({ days: 76, goal: 32 })
  expect(examPlan(60, 10, today, '2027-01-02', 0)).toEqual({ days: 3, goal: 24 })
  expect(examPlan(60, 80, today, '2027-01-02', 0)).toEqual({ days: 3, goal: 30 })
  expect(examPlan(60, 80, today, '2026-12-31', 0)).toEqual({ days: 1, goal: 140 })
  expect(examPlan(1000, 0, today, '2027-01-13', 14)).toBeUndefined()
  expect(examPlan(1000, 0, today, '', 14)).toBeUndefined()
  expect(examPlan(0, 5, today, '2027-01-25', 14)).toBeUndefined()
})
const first = { key: '0-0', word: { name: 'cancel', trans: ['vt. 取消'] } }
const second = { key: '0-1', word: { name: 'explosive', trans: ['adj. 爆炸的'] } }
const now = +new Date(2026, 11, 31, 23, 59, 45)
function fixture() {
  const st = emptyProgress()
  const items: StudyItem[] = [first, second].map((e) => ({ ...e, kind: 'learn' }))
  return {
    ...st,
    chosen: true,
    session: {
      book: 0,
      mode: 'learn' as const,
      items,
      position: 0,
      start: 0,
      completed: 0,
      revealed: false,
      elapsed: 0,
    },
  }
}
function finishWord(st: Progress) {
  advance(st, undefined, now)
  advance(st, undefined, now)
}

test('plan follows local day boundaries, including a year change', () => {
  const due = [now + 86415000, now - 1, now + 1000, now + 15000, now + 2000].map((at) => ({
    at,
    interval: 1,
    word: first.word,
  }))
  const p = plan(Object.fromEntries(due.map((item, i) => [i, item])), new Date(now))
  expect(p.groups.map((g) => g.length)).toEqual([1, 2, 1, 1])
  expect(p.next).toBe(now + 1000)
  expect(p.tomorrow.getFullYear()).toBe(2027)
})
test('the group date survives backup and expires at local midnight without resetting the book', () => {
  const st = fixture()
  finishWord(st)
  syncSessionDay(st, new Date(now))
  const copy = decode(encode(st)).progress
  expect(copy.session?.day).toBe('2026-12-31')
  const tomorrow = new Date(now + 15000)
  expect(nextAction(copy, new Date(now)).action).toBe('resume')
  expect(nextAction(copy, tomorrow).action).toBe('learn')
  expect(syncSessionDay(copy, tomorrow)).toBe(true)
  expect(copy.session).toBeUndefined()
  expect(copy.days).toEqual({ '2026-12-31': 1 })
  expect(copy.cursor[0]).toBe(1)
  expect(copy.due[first.key].studiedAt).toBe(now)
})
test('older sessions use completed cards or activity dates and keep same-day work', () => {
  const st = fixture()
  finishWord(st)
  const tomorrow = new Date(now + 15000)
  const old = decode(encode(st)).progress
  old.stats['2027-01-01'] = { seconds: 2, reviews: 0 }
  syncSessionDay(old, tomorrow)
  expect(old.session).toBeUndefined()
  delete st.due[first.key].studiedAt
  const sameDay = decode(encode(st)).progress
  syncSessionDay(sameDay, new Date(now))
  expect(sameDay.session).toMatchObject({ day: '2026-12-31', completed: 1 })
  syncSessionDay(st, tomorrow)
  expect(st.session).toBeUndefined()
})
test('an undated group with no usable timestamps is dated once and expires at midnight', () => {
  const st = fixture()
  st.session.revealed = true
  syncSessionDay(st, new Date(now))
  expect(st.session).toMatchObject({ day: '2026-12-31', revealed: true })
  syncSessionDay(st, new Date(now + 15000))
  expect(st.session).toBeUndefined()
})
test('dated groups from 2.0.1 distinguish daily targets from extra and timed work', () => {
  const st: Progress = fixture()
  st.goal = 2
  const day = dateKey(new Date(now))
  st.session!.day = day
  expect(decode(encode(st)).progress.session?.plan).toBe('daily')
  st.days[day] = 2
  expect(decode(encode(st)).progress.session?.plan).toBe('extra')
  st.session!.targetMinutes = 2
  expect(sessionFor(decode(encode(st)).progress, 'timed', day)?.targetMinutes).toBe(2)
})
test('daily, timed and review positions survive a backup and expire together', () => {
  const st: Progress = fixture()
  const daily = st.session!
  daily.plan = 'daily'
  daily.day = dateKey(new Date(now))
  daily.revealed = true
  const timed = { ...fixture().session, day: daily.day, targetMinutes: 2, elapsed: 42 }
  activateSession(st, timed)
  activateSession(st, {
    ...fixture().session,
    day: daily.day,
    mode: 'review',
    items: [{ ...second, kind: 'review' }],
  })
  const copy = decode(encode(st)).progress
  expect(copy.session?.mode).toBe('review')
  expect(sessionFor(copy, 'timed', daily.day)).toMatchObject({ elapsed: 42, targetMinutes: 2 })
  expect(sessionFor(copy, 'daily', daily.day)?.revealed).toBe(true)
  expect(nextAction(copy, new Date(now)).label).toBe('继续学习')
  activateSession(copy, copy.paused!.daily!)
  expect(copy.paused?.daily).toBeUndefined()
  expect(copy.paused?.review?.items[0].key).toBe(second.key)
  expect(syncSessionDay(copy, new Date(now + 15000))).toBe(true)
  expect(copy.paused).toBeUndefined()
  expect(copy.session).toBeUndefined()
})
test('a review done inside a timed group is removed from a paused review exactly once', () => {
  const st: Progress = fixture()
  const review = st.session!
  review.mode = 'review'
  for (const e of review.items) e.kind = 'review'
  review.revealed = true
  st.due[first.key] = { word: first.word, at: now - 1, interval: 2 }
  const timed = { ...fixture().session, targetMinutes: 2 }
  timed.items[0].kind = 'review'
  activateSession(st, timed)
  finishWord(st)
  expect(review.items.map((item) => item.key)).toEqual([second.key])
  expect(review.revealed).toBe(false)
  expect(st.due[first.key].interval).toBe(4)
  expect(st.days).toEqual({})
  expect(st.stats['2026-12-31'].reviews).toBe(1)
})
test('removing and undoing bookmarks also updates a paused fuzzy group', () => {
  const st: Progress = fixture()
  const fuzzy = st.session!
  fuzzy.mode = 'fuzzy'
  for (const e of fuzzy.items) e.kind = 'fuzzy'
  addMark(st, first)
  addMark(st, second)
  activateSession(st, fixture().session)
  const undo = removeMarks(st, ['0:cancel'])
  expect(st.paused?.fuzzy?.items.map((e) => e.key)).toEqual([second.key])
  expect(undo()).toBe(true)
  expect(st.paused?.fuzzy).toBe(fuzzy)
  expect(st.session?.mode).toBe('learn')
})
test('double tap marking and undo do not reveal or advance a fresh word', () => {
  const st = fixture()
  const undo = addMark(st, first, st.session.items[0])!
  expect(st.session.revealed).toBe(false)
  expect(st.session.position).toBe(0)
  expect(undo()).toBe(true)
  finishWord(st)
  expect(st.due[first.key].interval).toBe(1)
  expect(st.marks).toEqual({})
})
test('marking in daily and completing in timed schedules one short review, without a second credit', () => {
  const st: Progress = fixture()
  const daily = st.session!
  daily.plan = 'daily'
  daily.revealed = true
  addMark(st, first, daily.items[0], now)
  activateSession(st, { ...fixture().session, targetMinutes: 2 })
  finishWord(st)
  expect(st.due[first.key].at).toBe(now + 60000)
  activateSession(st, daily)
  expect(daily.position).toBe(1)
  expect(daily.revealed).toBe(false)
  expect(previous(daily)).toBe(true)
  expect(advance(st, undefined, now + 10000)).toBe('revisited')
  expect(st.due[first.key].at).toBe(now + 60000)
  expect(st.days['2026-12-31']).toBe(1)
  expect(st.cursor[0]).toBe(1)
})
test('undo after advancing a new word restores the normal schedule without rolling back progress', () => {
  const st = fixture()
  const undo = addMark(st, first, st.session.items[0])!
  finishWord(st)
  expect(st.due[first.key].at).toBe(now + 60000)
  expect(undo()).toBe(true)
  expect(st.due[first.key].at).toBe(now + 86400000)
  expect(st.cursor[0]).toBe(1)
  expect(st.days['2026-12-31']).toBe(1)
  expect(undo()).toBe(false)
})
test('review undo keeps the longer interval and respects replacement records', () => {
  for (const replaced of [true, false]) {
    const st = fixture()
    st.session.items[0].kind = 'review'
    st.due[first.key] = { interval: 4, word: first.word, at: now - 10 }
    const undo = addMark(st, first, st.session.items[0])!
    finishWord(st)
    if (replaced) st.due[first.key] = { interval: 22, word: first.word, at: now + 20 }
    undo()
    expect(st.due[first.key].interval).toBe(replaced ? 22 : 8)
    expect(st.cursor[0]).toBeUndefined()
  }
})
test('a shifted review record cannot overwrite a different headword', () => {
  const st = fixture()
  const item = st.session.items[0]
  item.kind = 'review'
  item.originalKey = '0-2'
  st.due[first.key] = { interval: 4, word: second.word, at: now }
  st.due['0-2'] = { interval: 5, word: first.word, at: now }
  const undo = addMark(st, first, item)!
  finishWord(st)
  undo()
  expect(st.due[first.key].word.name).toBe('explosive')
  expect(st.due['0-2'].interval).toBe(10)
})
test('revisiting prior groups never counts twice and a marked word gets one short interval', () => {
  const st = fixture()
  st.session.items.shift()
  st.session.start = 1
  st.cursor[0] = 1
  addMark(st, second, st.session.items[0])
  advance(st)
  expect(previous(st.session, [first.word, second.word])).toBe(true)
  expect(advance(st)).toBe('revisited')
  finishWord(st)
  previous(st.session)
  expect(advance(st)).toBe('revisited')
  expect(st.cursor[0]).toBe(2)
  expect(st.days[dateKey(new Date(now))]).toBe(1)
  expect(st.due[second.key].interval).toBe(0)
  expect(schedule(st.session.items[1], st.due[second.key], now + 60000).interval).toBe(1)
})
test('precise ratings use FSRS, default flow advances as Good, and have previews for every state', () => {
  const st = fixture()
  st.settings.precise = true
  expect(advance(st)).toBe('revealed')
  expect(advance(st, undefined, now)).toBe('completed')
  expect(st.due[first.key].memory?.rating).toBe(Rating.Good)
  expect(advance(st)).toBe('revealed')
  advance(st, Rating.Easy, now)
  let prior = decode(encode(st)).progress.due[second.key]
  expect(prior.memory?.reps).toBe(1)
  expect(prior.interval).toBeGreaterThan(1)
  for (const rating of [Rating.Again, Rating.Hard, Rating.Good, Rating.Good, Rating.Easy] as const) {
    expect(preview(second.key, prior, new Date(prior.at))).toHaveLength(4)
    const next = schedule(st.session.items[1], prior, prior.at, rating)
    expect(next.at).toBeGreaterThan(prior.at)
    expect(next.memory?.reps).toBe(prior.memory!.reps + 1)
    st.due[second.key] = next
    prior = decode(encode(st)).progress.due[second.key]
  }
  expect(prior.memory?.lapses).toBe(1)
})
test('a plain flip never invents a grade', () => {
  const st = fixture()
  finishWord(st)
  expect(st.due[first.key].memory).toBeUndefined()
})
test('batch undo restores only the removed entries and preserves mark history', () => {
  const st = fixture()
  addMark(st, first)
  addMark(st, second)
  const undo = removeMarks(st, Object.keys(st.fuzzy))
  expect(st.fuzzy).toEqual({})
  addMark(st, first, undefined, now)
  undo()
  expect(Object.keys(st.fuzzy)).toHaveLength(2)
  expect(st.marks['0:cancel']).toBe(2)
  expect(st.fuzzy['0:cancel'].added).toBe(now)
})
test('undo keeps imported marks with identical dates in their original order', () => {
  const st = fixture()
  addMark(st, first, undefined, 0)
  addMark(st, second, undefined, 0)
  const order = Object.keys(st.fuzzy)
  const undo = removeMarks(st, [order[0]])
  const next = { ...st }
  undo(next)
  expect(Object.keys(next.fuzzy)).toEqual(order)
  expect(Object.keys(st.fuzzy)).toEqual([order[1]])
})
test('home resumes sessions, proposes achievable groups and accounts for past speed', () => {
  const st = emptyProgress()
  expect(nextAction(st).action).toBe('books')
  st.chosen = true
  expect(nextAction(st).action).toBe('learn')
  st.days['2026-12-30'] = 20
  expect(nextAction(st, new Date(2026, 11, 30))).toEqual({ action: 'extra', label: '再学 10 词' })
  st.stats['2026-12-30'] = { seconds: 200, reviews: 0 }
  expect(estimatedCount(st, 2)).toBe(12)
  st.due[first.key] = { word: first.word, at: now, interval: 1 }
  expect(nextAction(st, new Date(now + 1)).action).toBe('learn')
  expect(nextAction(fixture()).action).toBe('resume')
})
test('daily learning starts fresh after a break regardless of book position or review backlog', () => {
  const st = emptyProgress()
  st.chosen = true
  st.cursor[0] = 30
  const soon = new Date(2026, 0, 5, 12)
  st.days['2026-01-02'] = 2
  expect(nextAction(st, soon)).toEqual({ action: 'learn', label: '开始学习' })
  for (let i = 0; i < 30; i++) st.due['0-' + i] = { word: first.word, at: +soon - 1, interval: 1 }
  expect(nextAction(st, soon)).toEqual({ action: 'learn', label: '开始学习' })
  st.session = fixture().session
  expect(nextAction(st, soon)).toEqual({ action: 'resume', label: '继续学习' })
  delete st.session
  st.days['2026-01-05'] = 1
  expect(nextAction(st, soon)).toEqual({ action: 'learn', label: '继续学习' })
  st.days['2026-01-05'] = st.goal
  expect(nextAction(st, soon).label).toBe('复习 20 词')
})
test('only rated cards have a decay estimate', () => {
  const item = fixture().session.items[0]
  expect(recallEstimate(schedule(item, undefined, now), now)).toBeUndefined()
  const due = schedule(item, undefined, now, Rating.Good)
  expect(recallEstimate(due, now)).toBe(100)
  expect(recallEstimate(due, now + 86400000)).toBeLessThan(100)
  expect(recallEstimate(due, now + 5 * 86400000)).toBeLessThan(recallEstimate(due, now + 86400000)!)
})

test('手动延后只改计划，不伪造评分，旧版无依据的三连记录不再显示', () => {
  const st: Progress = fixture()
  expect(postponeCurrent(st, now)).toBeUndefined()
  advance(st, undefined, now)
  const undo = postponeCurrent(st, now)!
  expect(st.due[first.key]).toMatchObject({
    interval: 90,
    postponed: true,
    at: now + 90 * 86400000,
    streak: 0,
  })
  expect(st.due[first.key].memory).toBeUndefined()
  const restored = decode(encode(st)).progress
  expect(restored.due[first.key]).toMatchObject({ postponed: true, streak: 0 })
  const old = restored.due[first.key]
  delete old.postponed
  old.streak = 3
  expect(decode(encode(restored)).progress.due[first.key].streak).toBe(0)
  expect(undo(st)).toBe(true)
  expect(st.session).toMatchObject({ revealed: true, completed: 0, position: 0 })
  expect(st.days).toEqual({})
  expect(st.due).toEqual({})
  expect(st.cursor).toEqual({})
  expect(undo(st)).toBe(false)
  expect(advance(st, Rating.Good, now)).toBe('completed')
  expect(st.days[dateKey(new Date(now))]).toBe(1)
  expect(st.due[first.key].streak).toBe(1)
  expect(st.due[first.key].postponed).toBeUndefined()
})

test('自然增长至 90 天的间隔在备份恢复后保留已有的真实连续评分', () => {
  const st: Progress = fixture()
  const item = st.session!.items[0]
  const first = schedule(item, undefined, now, Rating.Good)
  const second = schedule(item, first, now + 86400000, Rating.Good)
  const third = schedule(item, second, now + 3 * 86400000, Rating.Good)
  st.due[item.key] = schedule(item, { ...third, interval: 50 }, now + 6 * 86400000)
  expect(decode(encode(st)).progress.due[item.key]).toMatchObject({
    interval: 90,
    streak: 3,
    postponed: false,
  })
})

test('撤销延后还原原评分、暂停组与复习次数，后续学习不会被旧撤销覆盖', () => {
  const st: Progress = fixture()
  const item = st.session!.items[0]
  item.kind = 'review'
  st.session!.mode = 'review'
  st.paused = { timed: { ...fixture().session, plan: 'timed', items: [{ ...item, marked: true }] } }
  const prior = schedule(item, undefined, now - 1000, Rating.Good)
  st.due[first.key] = prior
  advance(st, undefined, now)
  const undo = postponeCurrent(st, now)!
  expect(st.due[first.key].memory).toBe(prior.memory)
  expect(st.due[first.key].streak).toBe(1)
  expect(st.paused).toBeUndefined()
  expect(st.stats[dateKey(new Date(now))].reviews).toBe(1)
  const copy = { ...st }
  expect(undo(copy)).toBe(true)
  expect(copy.paused?.timed?.items[0]).toMatchObject({ key: first.key, marked: true })
  expect(st.due[first.key]).toBe(prior)
  expect(st.stats).toEqual({})
  const next: Progress = fixture()
  advance(next, undefined, now)
  const stale = postponeCurrent(next, now)!
  finishWord(next)
  expect(stale(next)).toBe(false)
  expect(next.cursor[0]).toBe(2)
})

test('统计与复习计划使用同一自然日，今天包含过去到期和稍后到期', () => {
  const st = emptyProgress()
  const times = [now - 86400000, now, now + 1000, now + 15000, now + 86415000, now + 7 * 86400000]
  for (const [i, at] of times.entries())
    st.due[i] = { at, interval: [0, 1, 3, 13, 14, 90][i], word: first.word }
  const calendar = reviewForecast(st.due, now)
  expect(calendar.map((day) => day.count)).toEqual([3, 1, 1, 0, 0, 0, 0])
  expect(calendar[1].key).toBe('2027-01-01')
  expect(reviewCounts(st.due, new Date(now))).toEqual({ ready: 2, later: 1 })
  expect(plan(st.due, new Date(now)).groups.map((list) => list.length)).toEqual([2, 1, 1, 2])
  expect(intervalBreakdown(st.due)).toEqual({ fresh: 2, growing: 2, longTerm: 2, total: 6 })
  expect(heatmap(st, 16, now)).toHaveLength(112)
})
