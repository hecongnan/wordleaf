import { DefaultScheduler, Rating, type Grade } from 'ts-fsrs'
import type { Due, StudyItem } from '../data/model'

const day = 86400000
const minute = 60000
let engine: DefaultScheduler<'FSRS-6'>
export async function setupSchedule() {
  engine = await DefaultScheduler({ version: 'FSRS-6', enableFuzz: false, maximumInterval: 90 })
}

export const ratings = [
  { grade: Rating.Again, label: '忘记了' },
  { grade: Rating.Hard, label: '困难' },
  { grade: Rating.Good, label: '记得' },
  { grade: Rating.Easy, label: '简单' },
] as const

// Use local midnight boundaries everywhere, including 23/25-hour daylight-saving days.
export function localMidnight(now: Date, offset: number) {
  const midnight = new Date(now)
  midnight.setHours(0, 0, 0, 0)
  midnight.setDate(midnight.getDate() + offset)
  return midnight
}

export function reviewCounts(due: Record<string, Due>, now: Date) {
  const tomorrow = +localMidnight(now, 1)
  let ready = 0,
    later = 0
  for (const item of Object.values(due)) {
    if (item.at <= +now) ready++
    else if (item.at < tomorrow) later++
  }
  return { ready, later }
}

export function plan(due: Record<string, Due>, now = new Date()) {
  const tomorrow = localMidnight(now, 1)
  const afterTomorrow = localMidnight(now, 2)
  const groups: [string, Due][][] = [[], [], [], []]
  const ordered = Object.entries(due).sort((a, b) => a[1].at - b[1].at)
  for (const item of ordered) {
    const at = item[1].at
    const n = at <= +now ? 0 : at < +tomorrow ? 1 : at < +afterTomorrow ? 2 : 3
    groups[n].push(item)
  }
  return { groups, next: ordered[groups[0].length]?.[1].at, tomorrow }
}

function cardFor(key: string, prior: Due | undefined, now: Date) {
  const base = engine.newCard({ cardId: key, now })
  const memory = prior?.memory
  if (!memory || !prior || memory.lastReviewAt > +now) return base
  return {
    ...base,
    stability: memory.stability,
    difficulty: memory.difficulty,
    reps: memory.reps,
    lapses: memory.lapses,
    learningStep: memory.learningStep,
    state: memory.state,
    scheduleStatus: memory.state === 2 ? ('review' as const) : ('learning' as const),
    scheduledDays: prior.interval,
    dueAt: new Date(prior.at),
    lastReviewAt: new Date(memory.lastReviewAt),
  }
}

export function intervalLabel(ms: number) {
  if (ms < 3600000) return Math.max(1, Math.round(ms / minute)) + ' 分钟'
  if (ms < day) return Math.round(ms / 3600000) + ' 小时'
  return Math.round(ms / day) + ' 天'
}

export function recallEstimate(due: Due | undefined, now = Date.now()) {
  const memory = due?.memory
  if (!memory || now < memory.lastReviewAt) return
  const elapsed = (now - memory.lastReviewAt) / day
  const estimate = engine.model.forgettingCurve(memory, elapsed)
  return Number.isFinite(estimate) ? Math.round(Math.max(0, Math.min(1, estimate)) * 100) : undefined
}

export function preview(key: string, prior: Due | undefined, now = new Date()) {
  const card = cardFor(key, prior, now)
  return [...engine.preview({ card, now })].map((item) => intervalLabel(+item.card.dueAt - +now))
}

export function schedule(item: StudyItem, prior: Due | undefined, now: number, grade?: Grade): Due {
  const word = item.word
  if (!grade) {
    // A flip is a study event, not a self-assessment. Leave the last FSRS evidence intact.
    const interval = Math.min(90, Math.max(1, (prior?.interval || 0) * 2))
    return {
      word,
      interval,
      at: now + interval * day,
      studiedAt: now,
      memory: prior?.memory,
      streak: prior?.streak,
      // Disambiguate a natural 90-day interval from legacy manual delays.
      ...(interval === 90 ? { postponed: false } : {}),
    }
  }
  const date = new Date(now)
  const card = cardFor(item.key, prior, date)
  const { card: next } = engine.review({ card, grade, now: date })
  const { stability, difficulty, reps, lapses, state, learningStep } = next
  const memory = {
    stability,
    difficulty,
    reps,
    lapses,
    state,
    learningStep,
    lastReviewAt: now,
    rating: grade,
  }
  return {
    word,
    at: +next.dueAt,
    studiedAt: now,
    interval: next.scheduledDays,
    memory: memory.state === 0 ? undefined : { ...memory, state: memory.state },
    streak: grade >= Rating.Good ? (prior?.streak ?? 0) + 1 : 0,
  }
}

export function shortReview(item: StudyItem, normal: Due, prior: Due | undefined, now: number): Due {
  const missed = schedule(item, prior, now, Rating.Again)
  return { ...normal, at: now + minute, interval: 0, memory: missed.memory, streak: 0 }
}
