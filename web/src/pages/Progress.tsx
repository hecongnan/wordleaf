import { useLayoutEffect, useRef } from 'preact/hooks'
import { ArrowRight, ChevronDown } from 'lucide-preact'
import { records } from '../learning/records'
import { books } from '../data/catalog'
import { useViewState } from '../ui/viewState'
import { plan } from '../learning/schedule'
import { sessionFor } from '../learning/session'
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
  const [expanded, setExpanded] = useViewState('expanded', [true, false, false, false])
  const resume = sessionFor(st, 'review')
  const start = (
    <button class="primary" disabled={busy.value} onClick={() => launch({ mode: 'review' })}>
      {resume ? '继续复习' : '开始复习'} <ArrowRight size={17} />
    </button>
  )
  return (
    <main class="content narrow">
      <Heading>复习计划</Heading>
      {!due && !next && !resume ? (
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
          {!due && (
            <div class="review-banner">
              <div>
                <h2>{resume ? '上次的复习还未结束' : '当前已复习完毕'}</h2>
                {next && <p>下一次复习 · {time(next)}</p>}
              </div>
              {resume ? (
                start
              ) : (
                <button class="quiet" onClick={() => navigate('home')}>
                  回到首页
                </button>
              )}
            </div>
          )}
          {groups.map(
            (items, i) =>
              items.length > 0 && (
                <section key={i} class="due-group">
                  <div class="group-head">
                    <h2>
                      <button
                        class="group-label"
                        aria-expanded={expanded[i]}
                        onClick={() =>
                          setExpanded(expanded.map((state, k) => (k === i ? !state : state)))
                        }
                      >
                        {['待复习', '今天稍后', '明天', '更晚'][i]} <small>{items.length} 词</small>
                        <ChevronDown size={18} />
                      </button>
                    </h2>
                    {i === 0 && start}
                  </div>
                  {i === 0 && due > 20 && (
                    <p class="group-note">每组最多 20 词，优先复习最早到期的词。</p>
                  )}
                  {expanded[i] && (
                    <EntryList
                      allowMark
                      items={items.map(([key, d]) => ({ ...d, key, id: key }))}
                      detail={i ? (d) => time(d.at, i === 3) : undefined}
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

export function Stats() {
  const [range, setRange] = useViewState('range', 7)
  const [metric, setMetric] = useViewState<'learned' | 'reviews'>('metric', 'learned')
  const [focus, setFocus] = useViewState('day', 0)
  const st = progress.value
  const now = tick.value
  const days = records(st, range, now)
  const current = days[days.length - 1 - focus] || days[days.length - 1]
  const max = Math.max(1, ...days.map((d) => d[metric]))
  const unit = metric === 'learned' ? '词' : '次'
  const chart = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const viewport = chart.current
    const column = viewport?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (!viewport || !column) return
    // Restore the selected day without moving the page vertically.
    const start = column.offsetLeft
    const end = start + column.offsetWidth
    if (start < viewport.scrollLeft) viewport.scrollLeft = start
    else if (end > viewport.scrollLeft + viewport.clientWidth)
      viewport.scrollLeft = end - viewport.clientWidth
  }, [range, current.key])
  const activeDays = days.filter((d) => d.active).length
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
        <section class="activity" aria-label="学习记录">
          <div class="totals">
            {(['learned', 'reviews'] as const).map((key) => (
              <div key={key}>
                <button
                  aria-pressed={key === metric}
                  aria-controls="chart"
                  onClick={() => setMetric(key)}
                >
                  <small>{key === 'learned' ? '新学词数' : '复习次数'}</small>
                  <b>
                    {totals[key]}
                    <small>{key === 'learned' ? ' 词' : ' 次'}</small>
                  </b>
                </button>
              </div>
            ))}
            <div>
              <small>学习时长</small>
              <b>
                {totals.seconds < 60 ? totals.seconds : Math.round(totals.seconds / 60)}
                <small>{totals.seconds < 60 ? ' 秒' : ' 分钟'}</small>
              </b>
            </div>
          </div>
          <div class="chart-head">
            <h2>{metric === 'learned' ? '每日新学' : '每日复习'}</h2>
            <small>
              近 {range} 天学习了 {activeDays} 天
            </small>
          </div>
          <div class="chart-scroll" id="chart" ref={chart}>
            <div class={'columns bars-' + range}>
              {days.map((d, i) => (
                <button
                  key={d.key}
                  aria-label={d.date + '，新学 ' + d.learned + ' 词，复习 ' + d.reviews + ' 次'}
                  title={d.date + ' · ' + d[metric] + ' ' + unit}
                  aria-pressed={d.key === current.key}
                  onClick={() => setFocus(days.length - 1 - i)}
                >
                  <span class="bar">
                    {range === 7 && <span>{d[metric]}</span>}
                    <i style={{ height: (d[metric] / max) * 100 + '%' }} />
                  </span>
                  {range === 7 ? '周' + d.label : Number(d.key.slice(-2))}
                </button>
              ))}
            </div>
          </div>
          <p role="status">
            {current.date} · 新学 {current.learned} 词 · 复习 {current.reviews} 次
          </p>
        </section>
        <section class="book-stats">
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
