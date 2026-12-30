import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  Check,
  CalendarClock,
  ChevronDown,
  Ellipsis,
  Headphones,
  Volume2,
  X,
} from 'lucide-preact'
import type { Grade } from 'ts-fsrs'
import { dateKey, sessionKind, wordId, type Progress, type Session } from '../data/model'
import { resolveEntry } from '../data/library'
import { preview, ratings, reviewCounts } from '../learning/schedule'
import { dailyRemaining, nextAction, reviewBatch, reviewTarget } from '../learning/session'
import { Definition, phonetic } from '../ui/Definition'
import { useCardGestures } from '../ui/gestures'
import { speaking, stopSpeaking } from '../platform/audio'
import {
  busy,
  exitStudy,
  goPrevious,
  launch,
  mark,
  postponeWord,
  navigate,
  notice,
  notify,
  page,
  panel,
  progress,
  readThisGroup,
  startNext,
  step,
  toggleMark,
  transition,
  voice,
  secondsLeft,
  studyClock,
} from '../store'

const celebrated = new WeakSet<Session>()

function Summary({ s, st }: { s: Session; st: Progress }) {
  const learned = s.items.filter((e) => e.kind === 'learn').length
  const reviewed = s.items.filter((e) => e.kind === 'fuzzy' || e.kind === 'review').length
  const marked = s.items.filter((e) => e.kind !== 'past' && st.fuzzy[wordId(e.key, e.word.name)])
  const now = new Date()
  const { ready } = reviewCounts(st.due, now)
  const { action, label } = nextAction(st, now, ready)
  const today = st.days[dateKey(now)] || 0
  const reached = today >= st.goal
  const achieved = reached && today - learned < st.goal
  const [celebrate] = useState(() => achieved && !celebrated.has(s))
  useEffect(() => {
    if (celebrate) celebrated.add(s)
  }, [celebrate, s])
  const summary = [
    learned && '新学 ' + learned + ' 词',
    reviewed && '复习 ' + reviewed + ' 次',
    s.elapsed &&
      '用时 ' + (s.elapsed >= 60 ? Math.floor(s.elapsed / 60) + ' 分 ' : '') + (s.elapsed % 60) + ' 秒',
  ].filter(Boolean)
  const next = (
    <button
      class={reached ? 'quiet' : 'primary'}
      disabled={busy.value}
      onClick={() => startNext(action)}
    >
      {label}
      {action === 'learn' && ' · 还剩 ' + dailyRemaining(st, now) + ' 词'}
      <ArrowRight size={18} />
    </button>
  )
  return (
    <section class="summary">
      <div class="summary-page">
        <span class={'summary-badge' + (celebrate ? ' celebrate' : '')} aria-hidden="true">
          <Check size={22} />
        </span>
        <h1>{achieved ? '今日目标已达成' : '本组学习完成'}</h1>
        <p>本组{summary.join(' · ')}</p>
        <div class="stack">
          {!reached && next}
          {s.mode === 'review' && ready > 0 && action !== 'review' && (
            <button class="secondary" disabled={busy.value} onClick={() => launch({ mode: 'review' })}>
              再复习 {Math.min(ready, reviewBatch)} 词 <ArrowRight size={16} />
            </button>
          )}
          <button class={reached ? 'primary' : 'quiet'} onClick={() => navigate('home', true)}>
            回到首页
          </button>
          {reached && next}
          {!!marked.length && (
            <button
              class="quiet"
              onClick={() =>
                launch({ mode: 'fuzzy', ids: marked.map((e) => wordId(e.key, e.word.name)) })
              }
            >
              巩固本组模糊词 · {marked.length} 词
            </button>
          )}
        </div>
      </div>
    </section>
  )
}

function Countdown() {
  const seconds = secondsLeft.value
  return (
    <small>
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
    </small>
  )
}

export function Study() {
  const st = progress.value
  const s = st.session!
  const item = s.items[s.position]
  const entry = item && resolveEntry(item.key, item.word)
  const read = entry && phonetic(entry.word)
  const longTitle = entry && entry.word.name.length >= 13
  const revealed = s.revealed
  const old = s.position < s.completed
  const listening = st.settings.listening && !s.readInstead && !revealed && !old
  const [failure, setFailure] = useState<{ item: typeof item; message: string }>()
  const problem = failure?.item === item ? failure?.message : undefined
  function playWord(automatic = false) {
    if (!entry) return
    setFailure(undefined)
    voice(entry.word.name, st.settings.accent, (message) => {
      if (listening) setFailure({ item, message })
      else if (!automatic || !notice.peek()?.undo) notify(message)
    })
  }
  const precise = st.settings.precise && !!entry
  const rating = precise && revealed && !old
  const marked = entry && !!st.fuzzy[wordId(entry.key, entry.word.name)]
  // Only daily study uses the daily goal. Prefetched earlier words are for
  // reading back and must never inflate either side of the group counter.
  const kind = sessionKind(s)
  const daily = kind === 'daily'
  const history = Math.max(
    0,
    s.items.findIndex((e) => e.kind !== 'past'),
  )
  const completed = daily ? st.days[s.day || dateKey()] || 0 : s.completed - history
  const count = daily ? st.goal : s.items.length - history
  const counter = {
    daily: '今日已学',
    review: '本组复习',
    fuzzy: '模糊词',
    extra: '本组加练',
    timed: '本组已学',
  }[kind]
  const canGoBack = s.position > 0 || s.start > 0
  const sheet = useRef<HTMLElement>(null)
  const id = entry?.key
  const blocked = !!panel.value
  useEffect(() => {
    studyClock()
    const timer = setInterval(studyClock, 1000)
    return () => clearInterval(timer)
  }, [s])
  function flip(grade?: Grade, skip = false) {
    if (!entry || panel.peek() || page.peek() !== 'study') return
    step(grade, skip)
  }
  function back() {
    if (!canGoBack || busy.peek()) return
    void goPrevious()
  }
  const gestures = useCardGestures({
    id: id + '-' + revealed + '-' + blocked,
    flip: () => flip(),
    mark: entry && st.settings.doubleTap && s.mode !== 'fuzzy' ? () => mark(entry, item) : undefined,
    next: () => flip(undefined, true),
    previous: back,
    read: voice,
  })
  // Resume audio after closing settings only when the current question needs it.
  const prompt = !!entry && listening && !blocked
  useEffect(() => {
    if (prompt || (st.settings.autoSpeak && !old && !s.readInstead && !revealed && !blocked))
      playWord(true)
  }, [item, prompt])
  useLayoutEffect(() => {
    stopSpeaking()
  }, [blocked])
  useLayoutEffect(() => {
    const host = sheet.current
    if (!host) return
    if (!revealed || transition.peek() !== 'reveal') host.scrollTop = 0
    if (document.activeElement === document.body) host.focus({ preventScroll: true })
  }, [id, revealed])
  useLayoutEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (panel.peek() || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return
      const key = event.key.toLowerCase()
      if (
        (key === 'enter' || key === ' ') &&
        event.target instanceof Element &&
        event.target.closest('button,summary,a')
      )
        return
      if (key === 'escape') exitStudy()
      else if (key === 'arrowleft') back()
      else if (!entry) return
      else if (key === ' ' || key === 'enter' || key === 'arrowright') flip()
      else if (key === 'm') toggleMark(entry, item)
      else if (key === 'k' && revealed && !old) postponeWord()
      else if (key === 's' || key === 'v') playWord()
      else if (rating && /^[1-4]$/.test(key)) flip(ratings[Number(key) - 1].grade)
      else return
      event.preventDefault()
    }
    document.addEventListener('keydown', shortcut)
    return () => document.removeEventListener('keydown', shortcut)
  })
  const labels = rating ? preview(item.key, reviewTarget(st, item).prior) : []
  const previous = (
    <button
      class="icon"
      disabled={!canGoBack || busy.value}
      aria-label="上一个单词"
      title="上一个单词"
      aria-keyshortcuts="ArrowLeft"
      onClick={back}
    >
      <ArrowLeft size={20} />
    </button>
  )
  const bookmark = entry && (
    <button
      class="icon mark-control"
      aria-label={marked ? '移出模糊单词' : '加入模糊单词'}
      aria-pressed={!!marked}
      aria-keyshortcuts="M"
      onClick={() => toggleMark(entry, item)}
    >
      {marked ? <BookmarkCheck size={20} /> : <Bookmark size={20} />}
    </button>
  )
  const speak = entry && (
    <button
      class={'icon read-word' + (speaking.value ? ' is-speaking' : '')}
      data-control
      aria-label="朗读单词"
      title="朗读单词"
      aria-keyshortcuts="S V"
      onClick={() => playWord()}
    >
      <Volume2 size={20} />
    </button>
  )
  const showPhonetic = read && (revealed || (st.settings.phonetic && !listening))
  return (
    <main class={'study' + (precise ? ' precise' : '')} id="dialog" aria-label="背词">
      <header class="study-top">
        <button class="icon" aria-label="退出背词" onClick={exitStudy}>
          <X />
        </button>
        {precise && previous}
        <button
          class="position"
          onClick={() => {
            panel.value = 'history'
          }}
        >
          <span class="sr-only">本组学习记录</span>
          {s.targetMinutes && entry && <Countdown />}
          <span>{old ? '回看' : counter}</span>{' '}
          <span>
            {completed} / {count}
          </span>
          <ChevronDown size={15} />
        </button>
        {precise && bookmark}
        <button
          class="icon"
          aria-label="背词设置"
          onClick={() => {
            panel.value = 'settings'
          }}
        >
          <Ellipsis />
        </button>
      </header>
      <progress
        class="study-progress"
        value={Math.min(count, completed)}
        max={count}
        aria-label={daily ? '今日学习进度' : '本组学习进度'}
        aria-valuetext={counter + ' ' + completed + ' / ' + count}
      />
      {entry ? (
        <section id="sheet" ref={sheet} tabIndex={-1} {...gestures} aria-label="单词卡">
          <div class="sheet-inner" key={id}>
            <div class="card-content" data-transition={transition.peek()}>
              {listening ? (
                <div class="listen-prompt">
                  <button
                    class={'listen-veil' + (speaking.value ? ' is-speaking' : '')}
                    data-control
                    aria-label="再听一遍"
                    onClick={() => playWord()}
                  >
                    <Headphones size={26} />
                  </button>
                  {problem ? (
                    <div class="listen-recovery" data-control>
                      <p role="alert">{problem}</p>
                      <div class="actions centered">
                        <button class="secondary" onClick={() => playWord()}>
                          重试朗读
                        </button>
                        <button class="primary" onClick={readThisGroup}>
                          本组改看词
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p class="listen-hint">听音辨义 · 点击卡片查看拼写与释义</p>
                  )}
                </div>
              ) : (
                <button class="headword" data-say={entry.word.name} aria-describedby="tap-help">
                  <span
                    class={longTitle ? 'focus-word extended' : 'focus-word'}
                    lang="en"
                    style={longTitle ? { '--letters': entry.word.name.length } : undefined}
                  >
                    {entry.word.name}
                  </span>
                </button>
              )}
              {(showPhonetic || (precise && !listening)) && (
                <div class="pronunciation" data-say={entry.word.name}>
                  {showPhonetic && <span class="ipa">/{read}/</span>}
                  {precise && !listening && speak}
                </div>
              )}
              {revealed && <Definition word={entry.word} study />}
              {revealed && !old && (
                <div class="master-bar">
                  <button
                    class="quiet master-btn"
                    data-control
                    aria-keyshortcuts="K"
                    onClick={postponeWord}
                  >
                    <CalendarClock size={15} />
                    90 天后再复习
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>
      ) : (
        <Summary s={s} st={st} />
      )}
      <footer class="study-tools">
        {rating ? (
          <div class="tool-row ratings" role="group" aria-label="回忆评分">
            <span id="tap-help" class="sr-only">
              请在下方选择评分
            </span>
            {ratings.map(({ grade, label }, i) => (
              <button key={grade} onClick={() => flip(grade)}>
                {label}
                <small>{labels[i]}</small>
              </button>
            ))}
          </div>
        ) : (
          <div class="tool-row">
            {!precise && previous}
            {entry ? (
              <>
                {!precise && !listening && speak}
                <button
                  id="tap-help"
                  class={'tap-help' + (revealed ? ' revealed' : '')}
                  onClick={() => flip()}
                >
                  {revealed ? '下一个' : '点击查看释义'}
                  {revealed && <ArrowRight size={16} />}
                </button>
                {!precise && bookmark}
              </>
            ) : (
              <button
                class="quiet"
                onClick={() => {
                  panel.value = 'history'
                }}
              >
                查看本组记录
              </button>
            )}
          </div>
        )}
        {entry && (
          <div class="study-shortcuts" aria-hidden="true">
            {!rating && (
              <span>
                <kbd>Space</kbd> {revealed ? '下一个' : '看释义'}
              </span>
            )}
            <span>
              <kbd>←</kbd> 回看
            </span>
            <span>
              <kbd>S</kbd> 朗读
            </span>
            <span>
              <kbd>M</kbd> 模糊
            </span>
            {rating && (
              <span>
                <kbd>1-4</kbd> 评分
              </span>
            )}
            {revealed && !old && (
              <span>
                <kbd>K</kbd> 延后 90 天
              </span>
            )}
          </div>
        )}
      </footer>
      <div class="sr-only" role="status">
        {!entry
          ? '本组学习完成'
          : listening
            ? '听音题，可重播或揭晓'
            : entry.word.name + (revealed ? '，' + entry.word.trans.join('。') : '')}
      </div>
    </main>
  )
}
