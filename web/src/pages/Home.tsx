import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import {
  ArrowRight,
  ArrowUpRight,
  ChevronRight,
  Clock3,
  Moon,
  PencilLine,
  RefreshCw,
  Sun,
  Sunrise,
  Sunset,
} from 'lucide-preact'
import { books } from '../data/catalog'
import { dateKey, type Entry } from '../data/model'
import { loadBook } from '../data/library'
import { definitionRows } from '../data/dictionary'
import { nextAction } from '../learning/session'
import { busy, launch, navigate, panel, progress, tick } from '../store'
import { Cover, More, Sound } from '../ui/shared'
import { period, Scenery } from '../ui/layout'
import { motion } from '../ui/motion'

const timeOfDay = {
  night: { title: '晚上好', Icon: Moon },
  dawn: { title: '早上好', Icon: Sunrise },
  day: { title: '下午好', Icon: Sun },
  dusk: { title: '傍晚好', Icon: Sunset },
}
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
    <section class="daily desk-section">
      <div class="subhead">
        <h2>每日一词</h2>
        <button class="quiet" onClick={() => setOffset((n) => n + 1)}>
          <RefreshCw size={15} />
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
              {entry.word.example?.[0] || '查看词条'}
              <ArrowUpRight size={16} />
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
  const percent = (100 * count) / book.total
  return (
    <section class="current-book desk-section">
      <button
        class="bound"
        onClick={() => {
          panel.value = { book: index }
        }}
      >
        <Cover book={index} />
        <span class="sr-only">查看词书详情</span>
      </button>
      <div class="book-details">
        <div class="subhead">
          <h2>{st.chosen ? '当前词书' : '推荐词书'}</h2>
          <More onClick={() => navigate('books')}>切换词书</More>
        </div>
        <button
          class="book-title"
          onClick={() => {
            panel.value = { book: index }
          }}
        >
          {book.name}
        </button>
        <progress max={book.total} value={count} aria-label="词书学习进度" />
        <div class="subhead">
          <span>
            {count.toLocaleString()} / {book.total.toLocaleString()} 词
          </span>
          <span>{Math.floor(percent)}%</span>
        </div>
      </div>
    </section>
  )
}

function Amount({ value, goal }: { value: number; goal?: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  const previous = useRef({ value, goal })
  useLayoutEffect(() => {
    const before = previous.current
    previous.current = { value, goal }
    const delta = value - before.value || (goal ?? 0) - (before.goal ?? 0)
    if (!delta || !ref.current || motion() !== 'full') return
    const animation = ref.current.animate(
      [
        { opacity: 0.48, transform: 'translateY(' + Math.sign(delta) * 8 + 'px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 230, easing: 'cubic-bezier(.25,.86,.32,1.18)' },
    )
    return () => animation.cancel()
  }, [value, goal])
  return (
    <span class="number" ref={ref}>
      <b>{value}</b>
      {goal !== undefined && <small>/ {goal}</small>}
    </span>
  )
}

export function Home() {
  const st = progress.value
  const now = new Date(tick.value)
  const day = dateKey(now)
  const hour = now.getHours()
  const { title, Icon } = timeOfDay[period(hour)]
  const greeting = hour >= 10 && hour < 12 ? '上午好' : hour === 12 ? '中午好' : title
  const { action, label, count } = nextAction(st, now)
  const due = Object.values(st.due).filter((d) => d.at <= +now).length
  const learned = st.days[day] || 0
  function start() {
    if (panel.peek()) return
    if (action === 'books') navigate('books')
    else if (action === 'resume') void launch()
    else if (action === 'review') void launch({ mode: 'review', count })
    else
      void launch({
        mode: 'learn',
        count: action === 'extra' ? 10 : count,
        mix: action === 'learn' && !count,
      })
  }
  return (
    <main class="home">
      <section class="hero">
        <Scenery />
        <div class="hero-content width">
          <div class="greeting">
            <div class="date">
              <Icon size={19} />
              <time dateTime={day}>
                {now.getMonth() + 1} 月 {now.getDate()} 日
              </time>
              <span>星期{'日一二三四五六'[now.getDay()]}</span>
            </div>
            <h1>
              {greeting}
              <span class="seal" aria-hidden="true">
                词叶
              </span>
            </h1>
          </div>
          <div class="today">
            <div class="measures">
              <button
                onClick={() => {
                  panel.value = 'goal'
                }}
              >
                <span>
                  今日新学 <PencilLine size={14} />
                </span>
                <Amount value={learned} goal={st.goal} />
                <span class="sr-only">词，调整目标</span>
              </button>
              <button onClick={() => navigate('review')}>
                <span>
                  待复习 <ChevronRight size={15} />
                </span>
                <Amount value={due} />
              </button>
              <button onClick={() => navigate('fuzzy')}>
                <span>
                  模糊单词 <ChevronRight size={15} />
                </span>
                <Amount value={Object.keys(st.fuzzy).length} />
              </button>
            </div>
            <div class="hero-actions">
              <button
                class="primary launch"
                data-act={action}
                disabled={busy.value}
                onClick={start}
                onPointerDown={beginHold}
                onPointerUp={cancelHold}
                onPointerCancel={cancelHold}
                onPointerLeave={cancelHold}
                onContextMenu={(e) => e.preventDefault()}
              >
                {busy.value ? '正在打开…' : label}
                <ArrowRight size={21} />
              </button>
              <button
                class="secondary"
                onClick={() => {
                  panel.value = 'duration'
                }}
              >
                <Clock3 size={18} />
                限时学习
              </button>
            </div>
          </div>
        </div>
      </section>
      <div class="home-foot width">
        <CurrentBook index={st.selected} />
        <DailyWord book={st.selected} today={day} />
      </div>
    </main>
  )
}
let held = 0
function beginHold() {
  held = window.setTimeout(() => {
    panel.value = 'duration'
  }, 520)
}
function cancelHold() {
  clearTimeout(held)
}
