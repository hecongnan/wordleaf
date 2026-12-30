import { useLayoutEffect, useRef } from 'preact/hooks'
import { ArrowRight, ChevronDown } from 'lucide-preact'
import { heatmap, intervalBreakdown, records, reviewForecast, streakInfo } from '../learning/records'
import { books } from '../data/catalog'
import { useViewState } from '../ui/viewState'
import { dateKey } from '../data/model'
import { plan, reviewCounts } from '../learning/schedule'
import { sessionFor, reviewBatch } from '../learning/session'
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
  const [day, setDay] = useViewState('reviewDay', '')
  const [showGloss, setGloss] = useViewState('gloss', false)
  const today = dateKey(new Date(tick.value))
  const filtering = !!day && day >= today
  const [expanded, setExpanded] = useViewState('expanded', [true, filtering, filtering, filtering])
  const visible = filtering
    ? groups.map((entries, i) =>
        i === 0
          ? day === today
            ? entries
            : []
          : entries.filter(([, item]) => dateKey(new Date(item.at)) === day),
      )
    : groups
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
          <div class="review-options">
            {filtering ? (
              <button class="quiet" onClick={() => setDay('')}>
                查看全部计划
              </button>
            ) : (
              <small>点击单词查看详情</small>
            )}
            <button class="quiet" aria-pressed={showGloss} onClick={() => setGloss(!showGloss)}>
              {showGloss ? '隐藏释义' : '显示释义'}
            </button>
          </div>
          {filtering && (
            <div class="review-context">
              {day === today ? '今天（含已到期）' : day.replace(/-/g, '/')} ·{' '}
              {visible.reduce((n, group) => n + group.length, 0)} 词
            </div>
          )}
          {!filtering && !due && (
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
          {visible.map(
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
                  {i === 0 && due > reviewBatch && (
                    <p class="group-note">每组最多 {reviewBatch} 词，优先复习最早到期的词。</p>
                  )}
                  {expanded[i] && (
                    <EntryList
                      allowMark
                      hideGloss={!showGloss}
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
  const streak = streakInfo(st, now)
  const heat = heatmap(st, 16, now)
  const [heatKey, setHeatKey] = useViewState('heatDay', '')
  const picked = heat.find((day) => day.key === heatKey) ?? heat[heat.length - 1]
  const heatGrid = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const grid = heatGrid.current
    const target = grid?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')
    if (!grid || !target) return
    const left = target.offsetLeft
    if (left < grid.scrollLeft) grid.scrollLeft = left
    if (left + target.offsetWidth > grid.scrollLeft + grid.clientWidth)
      grid.scrollLeft = left + target.offsetWidth - grid.clientWidth
  }, [picked.key])
  const { ready, later } = reviewCounts(st.due, new Date(now))
  const forecast = reviewForecast(st.due, now)
  const forecastMax = Math.max(1, ...forecast.map((b) => b.count))
  const forecastTotal = forecast.reduce((s, b) => s + b.count, 0)
  const mastery = intervalBreakdown(st.due)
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
                  aria-label={
                    d.date +
                    ' 周' +
                    d.label +
                    ' ' +
                    (metric === 'learned'
                      ? d.learned + ' 个新词，复习 ' + d.reviews + ' 次'
                      : d.reviews + ' 次复习，新学 ' + d.learned + ' 词')
                  }
                  title={d.date + ' · ' + d[metric] + ' ' + unit}
                  aria-pressed={d.key === current.key}
                  onClick={() => setFocus(days.length - 1 - i)}
                >
                  {range === 7 ? '周' + d.label : Number(d.key.slice(-2))}
                  <span class="bar">
                    {range === 7 && <span>{d[metric]}</span>}
                    <i style={{ height: (d[metric] / max) * 100 + '%' }} />
                  </span>
                </button>
              ))}
            </div>
          </div>
          <p role="status">
            {current.date} · 新学 {current.learned} 词 · 复习 {current.reviews} 次
          </p>

          <div class="heat-card">
            <div class="chart-head">
              <h2>近 16 周打卡</h2>
              <div class="streak-tags">
                <span class={'streak-pill' + (streak.current > 0 ? ' is-active' : '')}>
                  连续 {streak.current} 天
                </span>
                <small>累计 {streak.totalActive} 天</small>
              </div>
            </div>
            <div ref={heatGrid} class="heatmap" role="group" aria-label="近 16 周打卡，方向键选择日期">
              {heat.map((d, index) => (
                <button
                  key={d.key}
                  class={'heat-cell lv-' + d.level}
                  title={d.date + ' · 新学 ' + d.learned + ' 词 · 复习 ' + d.reviews + ' 次'}
                  aria-label={
                    d.date + ' 周' + d.label + '，新学 ' + d.learned + ' 词，复习 ' + d.reviews + ' 次'
                  }
                  aria-pressed={picked === d}
                  tabIndex={picked === d ? 0 : -1}
                  onClick={() => setHeatKey(d.key)}
                  onKeyDown={(event) => {
                    const delta: Record<string, number> = {
                      ArrowLeft: -7,
                      ArrowRight: 7,
                      ArrowUp: -1,
                      ArrowDown: 1,
                    }
                    if (!(event.key in delta)) return
                    event.preventDefault()
                    const next = index + delta[event.key]
                    if (!heat[next]) return
                    setHeatKey(heat[next].key)
                    heatGrid.current?.querySelectorAll('button')[next].focus({ preventScroll: true })
                  }}
                />
              ))}
            </div>
            <div class="heat-detail" role="status">
              {picked.date} 周{picked.label} · 新学 {picked.learned} 词 · 复习 {picked.reviews} 次
            </div>
          </div>
        </section>
        <section class="book-stats">
          <div class="forecast-card">
            <div class="chart-head">
              <h2>未来 7 天复习</h2>
              <small>{forecastTotal ? '共 ' + forecastTotal + ' 词' : '暂无待复习'}</small>
            </div>
            <div class="forecast-bars">
              {forecast.map((b, i) => (
                <button
                  key={b.key}
                  class={'forecast-col' + (i === 0 && b.count > 0 ? ' is-today' : '')}
                  disabled={!b.count}
                  onClick={() => navigate('review', false, { reviewDay: b.key })}
                >
                  <small>{b.label} </small>
                  <span class="forecast-val">
                    {b.count || ''}
                    <span class="sr-only">{b.count ? ' 词复习计划' : '无复习计划'}</span>
                  </span>
                  <span class="forecast-track">
                    <i style={{ height: (b.count / forecastMax) * 100 + '%' }} />
                  </span>
                </button>
              ))}
            </div>
            {forecastTotal > 0 && (
              <div class="forecast-info">
                <span>
                  现在到期 {ready} 词 · 今天稍后 {later} 词
                </span>
                <small>点柱形看计划</small>
              </div>
            )}
            {mastery.total > 0 && (
              <div class="mastery-wrap">
                <small>复习间隔分布</small>
                <div class="mastery-bar" aria-hidden="true">
                  {mastery.fresh > 0 && (
                    <i class="m-fresh" style={{ width: (mastery.fresh / mastery.total) * 100 + '%' }} />
                  )}
                  {mastery.growing > 0 && (
                    <i
                      class="m-growing"
                      style={{ width: (mastery.growing / mastery.total) * 100 + '%' }}
                    />
                  )}
                  {mastery.longTerm > 0 && (
                    <i
                      class="m-mastered"
                      style={{ width: (mastery.longTerm / mastery.total) * 100 + '%' }}
                    />
                  )}
                </div>
                <div class="mastery-legend">
                  <span>
                    <i class="m-fresh" /> 不足 3 天 · {mastery.fresh}
                  </span>
                  <span>
                    <i class="m-growing" /> 3–13 天 · {mastery.growing}
                  </span>
                  <span>
                    <i class="m-mastered" /> 14 天以上 · {mastery.longTerm}
                  </span>
                </div>
              </div>
            )}
          </div>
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
