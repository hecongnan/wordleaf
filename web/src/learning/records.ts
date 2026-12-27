import { dateKey, type Progress } from '../data/model'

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
