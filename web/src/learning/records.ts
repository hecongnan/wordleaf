import { localMidnight } from './schedule'
import { dateKey, type Due, type Progress } from '../data/model'

export function records(st: Progress, days: number, now: number) {
  const date = new Date(now)
  date.setHours(12, 0, 0, 0)
  date.setDate(date.getDate() - days + 1)
  return Array.from({ length: days }, () => {
    const key = dateKey(date)
    const learned = st.days[key] || 0
    const stats = st.stats[key]
    const reviews = stats?.reviews || 0
    const day = {
      key,
      learned,
      reviews,
      active: learned > 0 || reviews > 0,
      seconds: stats?.seconds || 0,
      label: '日一二三四五六'[date.getDay()],
      date: date.getMonth() + 1 + '月' + date.getDate() + '日',
    }
    date.setDate(date.getDate() + 1)
    return day
  })
}

export function streakInfo(st: Progress, now: number) {
  const activeSet = new Set<string>()
  for (const [k, n] of Object.entries(st.days)) if (n > 0) activeSet.add(k)
  for (const [k, s] of Object.entries(st.stats)) if (s.reviews > 0) activeSet.add(k)
  const d = new Date(now)
  d.setHours(12, 0, 0, 0)
  if (!activeSet.has(dateKey(d))) d.setDate(d.getDate() - 1)
  let current = 0
  while (activeSet.has(dateKey(d))) {
    current++
    d.setDate(d.getDate() - 1)
  }
  return { current, totalActive: activeSet.size }
}

export function heatmap(st: Progress, weeks: number, now: number) {
  const days = records(st, weeks * 7, now)
  const peak = Math.max(1, ...days.map((d) => d.learned + d.reviews))
  return days.map((d) => {
    const total = d.learned + d.reviews
    const level =
      total === 0 ? 0 : total >= peak * 0.75 ? 4 : total >= peak * 0.45 ? 3 : total >= peak * 0.2 ? 2 : 1
    return { ...d, total, level }
  })
}

export function reviewForecast(due: Record<string, Due>, now: number) {
  const date = new Date(now)
  const buckets = Array.from({ length: 7 }, (_, i) => {
    const d = localMidnight(date, i)
    const label =
      i === 0 ? '今天' : i === 1 ? '明天' : i === 2 ? '后天' : d.getMonth() + 1 + '/' + d.getDate()
    return { key: dateKey(d), label, count: 0, end: +localMidnight(date, i + 1) }
  })
  for (const item of Object.values(due)) {
    const bucket = buckets.find((day) => item.at < day.end)
    if (bucket) bucket.count++
  }
  return buckets
}

export function intervalBreakdown(due: Record<string, Due>) {
  let fresh = 0,
    growing = 0,
    longTerm = 0
  for (const item of Object.values(due)) {
    if (item.interval >= 14) longTerm++
    else if (item.interval >= 3) growing++
    else fresh++
  }
  return { total: fresh + growing + longTerm, fresh, growing, longTerm }
}
