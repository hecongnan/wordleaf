import { useEffect, useRef, useState } from 'preact/hooks'
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Bookmark,
  ChartNoAxesColumn,
  Check,
  ChevronDown,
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
import { reviewCounts } from '../learning/schedule'
import { nextAction, reviewBatch, sessionFor } from '../learning/session'
import { busy, launch, navigate, panel, progress, startNext, tick } from '../store'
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
      <div class="daily-head">
        <h2>每日一词</h2>
        <span class="dot-sep" aria-hidden="true">
          ·
        </span>
        <button class="quiet daily-swap" onClick={() => setOffset((n) => n + 1)}>
          <RefreshCw size={13} />
          {error ? '重试' : '换一个'}
        </button>
      </div>
      {error ? (
        <p>词书加载失败，请重试。</p>
      ) : (
        entry && (
          <div key={entry.key} class="daily-content">
            <div class="daily-word-row">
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
            </div>
            <p class="daily-gloss">
              {sense ? (
                <>
                  <i>{sense.prefix}</i> {sense.body}
                </>
              ) : (
                entry.word.trans[0]
              )}
            </p>
            <button
              lang="en"
              class="daily-line"
              onClick={() => {
                panel.value = { word: entry }
              }}
            >
              <span>{entry.word.example?.[0] || '查看词条'}</span>
              <ArrowUpRight size={14} />
            </button>
          </div>
        )
      )}
    </section>
  )
}

function EyebrowBook({ index, now, day }: { index: number; now: Date; day: string }) {
  const st = progress.value
  const count = st.cursor[index] || 0
  const book = books[index]
  return (
    <div class="eyebrow-pill" role="group" aria-label="当前词书">
      {st.chosen ? (
        <button
          class="bound eyebrow-icon"
          title="查看词书详情"
          onClick={() => {
            panel.value = { book: index }
          }}
        >
          <BookOpen size={14} aria-hidden="true" />
          <span class="sr-only">查看词书详情</span>
        </button>
      ) : (
        <span class="bound eyebrow-icon" aria-hidden="true">
          <BookOpen size={14} />
        </span>
      )}
      <time class="date" dateTime={day}>
        {now.getMonth() + 1}月{now.getDate()}日
      </time>
      <span class="dot-sep" aria-hidden="true">
        ·
      </span>
      <button class="book-link" onClick={() => navigate('books')}>
        <span class="book-title">{st.chosen ? book.name : '未选词书'}</span>
        {st.chosen && (
          <small class="eyebrow-count">
            {count.toLocaleString()}/{book.total.toLocaleString()}
          </small>
        )}
        <span class="sr-only">切换词书</span>
        <ChevronDown size={14} />
      </button>
    </div>
  )
}

export function Home() {
  const st = progress.value
  const now = new Date(tick.value)
  const day = dateKey(now)
  const { ready: due, later } = reviewCounts(st.due, now)
  const review = sessionFor(st, 'review', day)
  const { action, label } = nextAction(st, now, due)
  const primaryReviews = action === 'review' || (action === 'resume' && st.session?.mode === 'review')
  const learned = st.days[day] || 0
  const remaining = Math.max(0, st.goal - learned)
  const ratio = st.goal > 0 ? Math.min(1, learned / st.goal) : 1
  const radius = 58
  const circumference = 2 * Math.PI * radius
  const dashOffset = circumference * (1 - ratio)
  const tipAngle = (ratio * 360 - 90) * (Math.PI / 180)
  const tipX = 64 + radius * Math.cos(tipAngle)
  const tipY = 64 + radius * Math.sin(tipAngle)
  const activeDays = records(st, 7, +now).filter((d) => d.active).length
  const fuzzyCount = Object.keys(st.fuzzy).length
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
      <section class={'hero' + (due || review || later ? ' with-review' : '')}>
        <Scenery />
        <div class="home-stage">
          <EyebrowBook index={st.selected} now={now} day={day} />

          <div class="measures">
            <div
              class={'progress-ring' + (ratio > 0 ? ' is-lit' : '') + (!remaining ? ' is-done' : '')}
              style={{ '--lit': ratio.toFixed(3) }}
            >
              {/* Bulletproof circular liquid vessel */}
              <div class="liquid-vessel" aria-hidden="true">
                <div
                  class="liquid-level"
                  style={{
                    transform:
                      'translateY(' +
                      (100 - (ratio <= 0 ? 5 : ratio >= 1 ? 100 : 8 + ratio * 86)) +
                      '%)',
                  }}
                >
                  <svg
                    class="liquid-wave liquid-wave-back"
                    viewBox="0 0 240 16"
                    preserveAspectRatio="none"
                  >
                    <path d="M0,8 Q30,2 60,8 T120,8 T180,8 T240,8 L240,16 L0,16 Z" />
                  </svg>
                  <svg
                    class="liquid-wave liquid-wave-front"
                    viewBox="0 0 240 16"
                    preserveAspectRatio="none"
                  >
                    <path class="wave-fill" d="M0,8 Q30,14 60,8 T120,8 T180,8 T240,8 L240,16 L0,16 Z" />
                    <path class="wave-crest" fill="none" d="M0,8 Q30,14 60,8 T120,8 T180,8 T240,8" />
                  </svg>
                  <div class="liquid-body" />
                </div>
              </div>

              {/* Outer illuminated progress ring (strict SVG kebab-case for Preact) */}
              <svg class="ring-svg" viewBox="0 0 128 128" aria-hidden="true">
                <defs>
                  <linearGradient id="wl-arc-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stop-color="var(--ring-lit-start)" />
                    <stop offset="100%" stop-color="var(--ring-lit-end)" />
                  </linearGradient>
                </defs>
                <circle class="ring-track" cx="64" cy="64" r={radius} />
                {ratio > 0 && (
                  <g class="ring-lit-group">
                    <circle
                      class="ring-arc-glow"
                      cx="64"
                      cy="64"
                      r={radius}
                      transform="rotate(-90 64 64)"
                      stroke-dasharray={circumference}
                      stroke-dashoffset={dashOffset}
                    />
                    <circle
                      class="ring-arc"
                      cx="64"
                      cy="64"
                      r={radius}
                      stroke="url(#wl-arc-grad)"
                      transform="rotate(-90 64 64)"
                      stroke-dasharray={circumference}
                      stroke-dashoffset={dashOffset}
                    />
                    {ratio < 1 && (
                      <>
                        <circle class="ring-tip-halo" cx={tipX} cy={tipY} r="5.5" />
                        <circle class="ring-tip" cx={tipX} cy={tipY} r="2.6" />
                      </>
                    )}
                  </g>
                )}
              </svg>
              <div class="ring-center">
                {!remaining && (
                  <span class="done-badge" aria-hidden="true">
                    <Check size={18} />
                  </span>
                )}
                <h1>
                  {remaining ? (
                    <>
                      <span class="ring-prefix">{learned ? '剩余新词' : '今日新词'}</span>{' '}
                      <span class="ring-value">
                        <em>{remaining}</em> <span class="ring-unit">词</span>
                      </span>
                    </>
                  ) : (
                    <span class="ring-done-label">今日已达标</span>
                  )}
                </h1>
              </div>
            </div>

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
              <PencilLine size={13} />
              <span class="sr-only">，调整目标</span>
            </button>
          </div>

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
          </div>

          {(due > 0 || review || later > 0) && (
            <div class="review-quick">
              <button class="review-link" onClick={() => navigate('review')}>
                <span>
                  <strong>
                    {due ? '待复习 ' + due + ' 词' : review ? '上次复习未完成' : '当前已复习完毕'}
                  </strong>
                  {later > 0 && <small>今天稍后另有 {later} 词到期</small>}
                </span>
                <span class="review-link-end">
                  查看计划 <ChevronRight size={15} />
                </span>
              </button>
              {!primaryReviews && (due > 0 || review) && (
                <button
                  class="review-launch"
                  disabled={busy.value}
                  onClick={() => launch({ mode: 'review' })}
                >
                  <History size={16} />
                  {review ? '继续复习' : '先复习 ' + Math.min(due, reviewBatch) + ' 词'}
                  <ArrowRight size={16} />
                </button>
              )}
            </div>
          )}
          <nav class="home-meta-links" aria-label="快捷入口">
            <div class="meta-chip-row">
              <button
                class="meta-chip"
                onClick={() => {
                  panel.value = 'duration'
                }}
              >
                <Clock3 size={14} class="chip-icon" />
                <span>限时学习</span>
                <ChevronRight size={13} class="chip-arrow" />
              </button>
              {!due && !review && !later && st.chosen && (
                <button class="meta-chip" onClick={() => navigate('review')}>
                  <History size={14} class="chip-icon" />
                  <span>复习计划</span>
                </button>
              )}
              <button class="meta-chip" onClick={() => navigate('fuzzy')}>
                <Bookmark size={14} class="chip-icon" />
                <span>模糊词{fuzzyCount > 0 && <b>{fuzzyCount}</b>}</span>
                <ChevronRight size={13} class="chip-arrow" />
              </button>
            </div>
            <button class="meta-chip stats-chip" onClick={() => navigate('stats')}>
              <ChartNoAxesColumn size={14} class="chip-icon" />
              <span>{activeDays ? '近七天，学习了 ' + activeDays + ' 天' : '学习记录'}</span>
              <ChevronRight size={13} class="chip-arrow" />
            </button>
          </nav>
        </div>
      </section>

      <div class="home-stage home-foot">
        <DailyWord book={st.selected} today={day} />
      </div>
    </main>
  )
}
