import { useEffect, useRef, useState } from 'preact/hooks'
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Bookmark,
  ChartNoAxesColumn,
  Check,
  ChevronRight,
  Clock3,
  History,
  PencilLine,
  RefreshCw,
} from 'lucide-preact'
import { records } from '../learning/records'
import { books } from '../data/catalog'
import { dateKey, type Entry } from '../data/model'
import { loadBook } from '../data/library'
import { definitionRows } from '../data/dictionary'
import { nextAction } from '../learning/session'
import { busy, navigate, panel, progress, startNext, tick } from '../store'
import { Sound } from '../ui/shared'
import { Scenery } from '../ui/layout'

function DailyWord({ book, today }: { book: number; today: string }) {
  const [entry, setEntry] = useState<Entry>()
  const [error, setError] = useState(false)
  const [offset, setOffset] = useState(0)
  useEffect(() => {
    let active = true
    loadBook(book)
      .then(({ words }) => {
        if (!active) return
        const seed = Math.floor(Date.parse(today) / 86400000) + offset * 59
        for (let i = 0; i < words.length; i++) {
          const index = (seed + i) % words.length
          const word = words[index]
          if (
            word.example?.[0] &&
            word.name.length <= 14 &&
            word.example[0].length < 90 &&
            word.trans[0].length < 26 &&
            /^[a-z]+$/.test(word.name)
          ) {
            setEntry({ key: book + '-' + index, word })
            setError(false)
            return
          }
        }
        setEntry({ key: book + '-0', word: words[0] })
      })
      .catch(() => {
        if (active) setError(true)
      })
    return () => {
      active = false
    }
  }, [book, today, offset])
  const sense = entry && definitionRows(entry.word).senses[0]
  return (
    <section class="daily">
      <div class="subhead">
        <h2>每日一词</h2>
        <button class="quiet" onClick={() => setOffset((n) => n + 1)}>
          <RefreshCw size={14} />
          {error ? '重试' : '换一个'}
        </button>
      </div>
      {error ? (
        <p>词书加载失败，请重试。</p>
      ) : (
        entry && (
          <div key={entry.key} class="daily-content">
            <div class="line">
              <button
                lang="en"
                class="daily-title"
                onClick={() => {
                  panel.value = { word: entry }
                }}
              >
                {entry.word.name}
              </button>
              <Sound text={entry.word.name} />
              <span class="daily-gloss">
                {sense ? (
                  <>
                    <i>{sense.prefix}</i> {sense.body}
                  </>
                ) : (
                  entry.word.trans[0]
                )}
              </span>
            </div>
            <button
              lang="en"
              class="daily-line"
              onClick={() => {
                panel.value = { word: entry }
              }}
            >
              <span>{entry.word.example?.[0] || '查看词条'}</span>
              <ArrowUpRight size={15} />
            </button>
          </div>
        )
      )}
    </section>
  )
}

function CurrentBook({ index }: { index: number }) {
  const st = progress.value
  const count = st.cursor[index] || 0
  const book = books[index]
  return (
    <section class="current-book" aria-label={st.chosen ? '当前词书' : '推荐词书'}>
      <button
        class="bound book-badge"
        title="查看词书详情"
        onClick={() => {
          panel.value = { book: index }
        }}
      >
        <BookOpen size={19} aria-hidden="true" />
        <span class="sr-only">查看词书详情</span>
      </button>
      <button class="book-link" onClick={() => navigate('books')}>
        <span class="book-meta">
          <span class="book-title">{book.name}</span>
          <small>
            {st.chosen ? '已学 ' + count.toLocaleString() + ' / ' : '推荐词书 · '}
            {book.total.toLocaleString()}&nbsp;词
          </small>
        </span>
        <span class="sr-only">切换词书</span>
        <ChevronRight size={17} />
      </button>
    </section>
  )
}

export function Home() {
  const st = progress.value
  const now = new Date(tick.value)
  const day = dateKey(now)
  const due = Object.values(st.due).filter((d) => d.at <= +now).length
  const { action, label } = nextAction(st, now, due)
  const learned = st.days[day] || 0
  const remaining = Math.max(0, st.goal - learned)
  const activeDays = records(st, 7, +now).filter((d) => d.active).length
  const hold = useRef(0)
  const cancelHold = () => clearTimeout(hold.current)
  useEffect(() => cancelHold, [])
  function beginHold(e: PointerEvent) {
    cancelHold()
    if (!e.isPrimary || e.button !== 0) return
    hold.current = window.setTimeout(() => {
      if (!panel.peek()) panel.value = 'duration'
    }, 520)
  }
  return (
    <main class="home">
      <section class="hero">
        <Scenery />
        <div class="home-wrap">
          <div class="measures">
            <time class="date" dateTime={day}>
              {now.getMonth() + 1} 月 {now.getDate()} 日 · 星期{'日一二三四五六'[now.getDay()]}
            </time>
            <h1>
              {remaining ? (
                <>
                  {learned ? '还剩' : '今日计划'} <em>{remaining}</em> 词
                </>
              ) : (
                <>
                  今日已达标
                  <span class="done-badge" aria-hidden="true">
                    <Check size={15} />
                  </span>
                </>
              )}
            </h1>
            <div class="goal-bar">
              <progress value={Math.min(st.goal, learned)} max={st.goal} aria-hidden="true" />
              <button
                class="quiet goal-link"
                onClick={() => {
                  panel.value = 'goal'
                }}
              >
                今日已学{' '}
                <span class="number">
                  <b>{learned}</b> / {st.goal}
                </span>{' '}
                词
                <PencilLine size={14} />
                <span class="sr-only">，调整目标</span>
              </button>
            </div>
          </div>

          <CurrentBook index={st.selected} />

          <div class="hero-actions">
            <button
              class="primary launch"
              data-act={action}
              disabled={busy.value}
              onClick={() => startNext(action)}
              onPointerDown={beginHold}
              onPointerUp={cancelHold}
              onPointerCancel={cancelHold}
              onPointerLeave={cancelHold}
              onContextMenu={(e) => e.preventDefault()}
            >
              {busy.value ? '正在打开…' : label}
              <ArrowRight size={17} />
            </button>
            <button
              class="secondary timed-btn"
              onClick={() => {
                panel.value = 'duration'
              }}
            >
              <Clock3 size={16} />
              限时学习
            </button>
          </div>
        </div>
      </section>

      <div class="home-wrap home-foot">
        <div class="home-links">
          <button class="stat-pill" onClick={() => navigate('review')}>
            <span class="stat-pill-head">
              <History size={16} />
              <span>待复习</span>
            </span>
            <strong class={due > 0 ? 'accent-num' : undefined}>{due} 词</strong>
          </button>
          <button class="stat-pill" onClick={() => navigate('fuzzy')}>
            <span class="stat-pill-head">
              <Bookmark size={16} />
              <span>模糊词</span>
            </span>
            <strong>{Object.keys(st.fuzzy).length} 词</strong>
          </button>
          <button class="stat-pill wide-pill" onClick={() => navigate('stats')}>
            <span class="stat-pill-head">
              <ChartNoAxesColumn size={16} />
              <span>学习记录</span>
            </span>
            <small>{activeDays ? '近七天，学习了 ' + activeDays + ' 天' : '近七天暂无学习记录'}</small>
          </button>
        </div>
        <DailyWord book={st.selected} today={day} />
      </div>
    </main>
  )
}
