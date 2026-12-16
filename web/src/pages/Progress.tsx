import { useState } from 'preact/hooks'
import { ArrowRight, ChevronDown } from 'lucide-preact'
import { dateKey, type Progress } from '../data/model'
import { books } from '../data/catalog'
import { plan } from '../learning/schedule'
import { busy, launch, navigate, panel, progress, tick } from '../store'
import { EntryList } from '../ui/EntryList'
import { Empty, Heading } from '../ui/shared'

const time = (when: number, withDay = true) =>
  new Date(when).toLocaleString('zh-CN', {
    ...(withDay ? { month: 'short', day: 'numeric' } : {}),
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })

export function Review() {
  const st = progress.value
  const { groups, next } = plan(st.due, new Date(tick.value))
  const due = groups[0].length
  const [expanded, setExpanded] = useState([true, false, false, false])
  const resume = st.session?.mode === 'review' && st.session.completed < st.session.items.length
  return (
    <main class="content narrow">
      <Heading>复习计划</Heading>
      {!due && !next ? (
        <Empty title="从第一个单词开始">
          <p>学完新词后，复习时间会自动排在这里。</p>
          <button
            class="primary"
            onClick={() => (st.chosen ? launch({ mode: 'learn' }) : navigate('books'))}
          >
            {st.chosen ? '学习新词' : '选择词书'} <ArrowRight size={18} />
          </button>
        </Empty>
      ) : (
        <>
          <div class="surface review-banner">
            <div>
              <h2>{due ? '现在可复习 ' + due + ' 词' : '当前已复习完毕'}</h2>
              <p>{next ? '下一次复习 · ' + time(next) : '每组最多 20 词，随时可以暂停。'}</p>
            </div>
            {due > 0 || resume ? (
              <button class="primary" disabled={busy.value} onClick={() => launch({ mode: 'review' })}>
                {resume ? '继续复习' : '开始复习'} <ArrowRight size={17} />
              </button>
            ) : (
              <button class="secondary" onClick={() => navigate('home')}>
                回到首页
              </button>
            )}
          </div>
          {groups.map(
            (items, i) =>
              items.length > 0 && (
                <section key={i} class="due-group">
                  <h2>
                    <button
                      class="group-label"
                      aria-expanded={expanded[i]}
                      onClick={() => setExpanded(expanded.map((state, k) => (k === i ? !state : state)))}
                    >
                      {['现在可复习', '今天稍后', '明天', '更晚'][i]} <small>{items.length} 词</small>
                      <ChevronDown size={18} />
                    </button>
                  </h2>
                  {expanded[i] && (
                    <EntryList
                      items={items.map(([key, d]) => ({ ...d, key, id: key }))}
                      detail={(d) => (i === 0 ? '待复习' : time(d.at, i === 3))}
                    />
                  )}
                </section>
              ),
          )}
        </>
      )}
    </main>
  )
}

function records(st: Progress, days: number, now: number) {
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
      total: learned + reviews,
      seconds: stats?.seconds || 0,
      label: '日一二三四五六'[date.getDay()],
      date: date.getMonth() + 1 + '月' + date.getDate() + '日',
    }
    date.setDate(date.getDate() + 1)
    return day
  })
}

export function Week() {
  const days = records(progress.value, 7, Date.now())
  return (
    <div class="week" aria-label="近七日学习">
      {days.map((d) => (
        <div
          class={d.total ? 'done' : ''}
          key={d.key}
          aria-label={d.date + '学习 ' + d.total + ' 词'}
          title={d.date + ' · ' + d.total + ' 词'}
        >
          <span>{d.label}</span>
          <i />
        </div>
      ))}
    </div>
  )
}

export function Stats() {
  const [range, setRange] = useState(7)
  const [focus, setFocus] = useState(0)
  const st = progress.value
  const now = tick.value
  const days = records(st, range, now)
  const current = days[days.length - 1 - focus] || days[days.length - 1]
  const max = Math.max(1, ...days.map((d) => d.total))
  const totals = days.reduce(
    (sum, d) => ({
      learned: sum.learned + d.learned,
      reviews: sum.reviews + d.reviews,
      seconds: sum.seconds + d.seconds,
    }),
    { learned: 0, reviews: 0, seconds: 0 },
  )
  const studied = books
    .map((book, i) => ({ ...book, id: i, count: st.cursor[i] || 0 }))
    .filter((b) => b.count || b.id === st.selected)
  return (
    <main class="content stats">
      <Heading
        actions={
          <div class="segments">
            {[7, 30].map((n) => (
              <button
                key={n}
                aria-pressed={range === n}
                onClick={() => {
                  setRange(n)
                  setFocus(0)
                }}
              >
                近 {n} 天
              </button>
            ))}
          </div>
        }
      >
        学习统计
      </Heading>
      <div class="stats-grid">
        <section class="surface">
          <div class="totals">
            <div>
              <small>新学词数</small>
              <b>{totals.learned}</b>
            </div>
            <div>
              <small>复习次数</small>
              <b>{totals.reviews}</b>
            </div>
            <div>
              <small>学习时长</small>
              <b>
                {totals.seconds < 60 ? totals.seconds : Math.round(totals.seconds / 60)}
                <small>{totals.seconds < 60 ? ' 秒' : ' 分钟'}</small>
              </b>
            </div>
          </div>
          <p role="status">
            {current.date} · 新学 {current.learned} 词 · 复习 {current.reviews} 词
          </p>
          <div class="chart-scroll">
            <div class={'columns bars-' + range}>
              {days.map((d, i) => (
                <button
                  key={d.key}
                  aria-label={d.date + '，新学 ' + d.learned + ' 词，复习 ' + d.reviews + ' 词'}
                  aria-pressed={d.key === current.key}
                  onClick={() => setFocus(days.length - 1 - i)}
                  ref={(el) => {
                    if (el && focus === 0 && i === days.length - 1 && range === 30)
                      el.parentElement!.parentElement!.scrollLeft = 9999
                  }}
                >
                  <span class="bar">
                    <i style={{ height: (d.total / max) * 100 + '%' }} />
                  </span>
                  {range === 7 ? '周' + d.label : Number(d.key.slice(-2))}
                </button>
              ))}
            </div>
          </div>
          <small>
            近 {range} 天有 {days.filter((d) => d.total).length} 天学习记录
          </small>
        </section>
        <section class="surface book-stats">
          <h2>词书进度</h2>
          {studied.map(({ name, id, count, total }) => (
            <button
              key={id}
              onClick={() => {
                panel.value = { book: id }
              }}
            >
              <span>{name}</span>
              <small>
                {count.toLocaleString()} / {total.toLocaleString()} 词
              </small>
              <progress max={total} value={count} aria-label={name + '进度'} />
            </button>
          ))}
          <button class="quiet" onClick={() => navigate('books')}>
            查看词书架 <ArrowRight size={17} />
          </button>
        </section>
      </div>
    </main>
  )
}
