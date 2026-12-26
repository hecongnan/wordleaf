import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  ChevronDown,
  Ellipsis,
  Leaf,
  Volume2,
  X,
} from 'lucide-preact'
import type { Grade } from 'ts-fsrs'
import { books } from '../data/catalog'
import { dateKey, wordId, type Progress, type Session } from '../data/model'
import { resolveEntry } from '../data/library'
import { preview, ratings } from '../learning/schedule'
import { reviewTarget } from '../learning/session'
import { Definition, phonetic } from '../ui/Definition'
import { useCardGestures } from '../ui/gestures'
import { depart, leaves, motion } from '../ui/motion'
import { Week } from './Progress'
import {
  busy,
  exitStudy,
  goPrevious,
  launch,
  mark,
  navigate,
  page,
  panel,
  progress,
  step,
  toggleMark,
  transition,
  voice,
  secondsLeft,
  studyClock,
} from '../store'

function Summary({ s, st }: { s: Session; st: Progress }) {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    leaves(host.current)
  }, [])
  const learned = s.items.filter((e) => e.kind === 'learn').length
  const reviewed = s.items.filter((e) => e.kind === 'fuzzy' || e.kind === 'review').length
  const marked = s.items.filter((e) => e.kind !== 'past' && st.fuzzy[wordId(e.key, e.word.name)])
  const remaining = books[st.selected].total - (st.cursor[st.selected] || 0)
  const moreReview = Object.values(st.due).filter((d) => d.at <= Date.now()).length
  const canReview = s.mode === 'review' && moreReview > 0
  return (
    <div class="summary">
      <div ref={host} class="celebrate" aria-hidden="true" />
      <Leaf size={38} strokeWidth={1.4} />
      <h1>{learned && (st.days[dateKey()] || 0) >= st.goal ? '今日目标已达成' : '本组学习完成'}</h1>
      <p>
        用时 {Math.floor(s.elapsed / 60)} 分 {s.elapsed % 60} 秒
      </p>
      <div class="summary-counts">
        <span>
          <b>{learned}</b>新学
        </span>
        <span>
          <b>{reviewed}</b>复习
        </span>
        <span>
          <b>{marked.length}</b>模糊词
        </span>
      </div>
      <Week />
      <div class="stack">
        {canReview ? (
          <button class="primary" onClick={() => launch({ mode: 'review' })}>
            继续复习 {Math.min(20, moreReview)} 词
          </button>
        ) : remaining > 0 ? (
          <button class="primary" onClick={() => launch({ mode: 'learn', count: 10 })}>
            再学 {Math.min(10, remaining)} 个 <ArrowRight size={18} />
          </button>
        ) : (
          <button class="primary" onClick={() => navigate('books', true)}>
            选择下一本
          </button>
        )}
        {!!marked.length && (
          <button
            class="secondary"
            onClick={() => launch({ mode: 'fuzzy', ids: marked.map((e) => wordId(e.key, e.word.name)) })}
          >
            巩固本组模糊词
          </button>
        )}
        <button class="quiet" onClick={() => navigate('home', true)}>
          回到首页
        </button>
      </div>
    </div>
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
  const revealed = s.revealed
  const old = s.position < s.completed
  const rating = st.settings.precise && revealed && !old && !!entry
  const marked = entry && !!st.fuzzy[wordId(entry.key, entry.word.name)]
  const past = s.items.findIndex((e) => e.kind !== 'past')
  const history = Math.max(0, past)
  const count = s.items.length - history
  const position = Math.min(count, s.position - history + 1)
  const canGoBack = s.position > 0 || s.start > 0
  const sheet = useRef<HTMLElement>(null)
  const outgoing = useRef<HTMLDivElement>(null)
  const head = useRef<HTMLButtonElement>(null)
  const top = useRef<number | undefined>(undefined)
  const [idle, setIdle] = useState(false)
  const id = entry?.key
  const blocked = !!panel.value
  useEffect(() => {
    studyClock()
    const timer = setInterval(studyClock, 1000)
    return () => clearInterval(timer)
  }, [s])
  function flip(grade?: Grade, skip = false) {
    if (!entry || panel.peek() || page.peek() !== 'study') return
    if (!revealed && !skip) {
      top.current = motion() === 'full' ? head.current?.getBoundingClientRect().top : undefined
    } else if (!st.settings.precise || old || grade) depart(head.current, outgoing.current, -1)
    step(grade, skip)
  }
  function back() {
    if (!canGoBack || busy.peek()) return
    depart(head.current, outgoing.current, 1)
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
  useEffect(() => {
    if (entry && st.settings.autoSpeak && !old) voice(entry.word.name)
  }, [id])
  useEffect(() => {
    let timeout = 0
    const show = () => {
      setIdle(false)
      clearTimeout(timeout)
      timeout = window.setTimeout(() => setIdle(true), 3600)
    }
    show()
    document.addEventListener('pointerdown', show)
    document.addEventListener('keydown', show)
    return () => {
      clearTimeout(timeout)
      document.removeEventListener('pointerdown', show)
      document.removeEventListener('keydown', show)
    }
  }, [id, revealed])
  useLayoutEffect(() => {
    const host = sheet.current
    if (!host) return
    const title = head.current
    const animation = motion()
    if (transition.peek() !== 'reveal' || !revealed) {
      host.scrollTop = 0
      const x = transition.peek() === 'back' ? -12 : 12
      if (animation !== 'off')
        host.querySelector('.card-content')?.animate(
          [
            { opacity: 0.25, transform: 'translateX(' + (animation === 'simple' ? 0 : x) + 'px)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: animation === 'simple' ? 100 : 145, easing: 'cubic-bezier(.2,.72,.3,1)' },
        )
    } else if (title && animation === 'full' && top.current !== undefined) {
      const dy = top.current - title.getBoundingClientRect().top
      top.current = undefined
      if (dy)
        title.animate([{ transform: 'translateY(' + dy + 'px)' }, { transform: 'none' }], {
          duration: 175,
          easing: 'cubic-bezier(.19,.82,.28,1)',
        })
    }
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
      else if (key === 's' || key === 'v') voice(entry.word.name)
      else if (rating && /^[1-4]$/.test(key)) flip(ratings[Number(key) - 1].grade)
      else return
      event.preventDefault()
    }
    document.addEventListener('keydown', shortcut)
    return () => document.removeEventListener('keydown', shortcut)
  })
  const labels = rating ? preview(item.key, reviewTarget(st, item).prior) : []
  return (
    <main class={'study' + (idle && !revealed ? ' idle' : '')} id="dialog" aria-label="背词">
      <div class="outgoing-word" ref={outgoing} aria-hidden="true" />
      <header class="study-top">
        <button class="icon" aria-label="退出背词" onClick={exitStudy}>
          <X />
        </button>
        <button
          class="position"
          onClick={() => {
            panel.value = 'history'
          }}
        >
          <span class="sr-only">本组学习记录</span>
          {s.targetMinutes && entry && <Countdown />}
          {position > 0 ? (
            <>
              {position} <span>/</span> {count}
            </>
          ) : (
            '回看'
          )}{' '}
          <ChevronDown size={15} />
        </button>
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
        value={Math.max(0, s.completed - history)}
        max={count}
        aria-label="本组学习进度"
      />
      {entry ? (
        <section id="sheet" ref={sheet} tabIndex={-1} {...gestures} aria-label="单词卡">
          <div class="sheet-inner" key={id}>
            <div class="card-content" data-transition={transition.peek()}>
              <button class="headword" ref={head} data-say={entry.word.name} aria-describedby="tap-help">
                <span
                  class="focus-word"
                  lang="en"
                  style={
                    entry.word.name.length > 13
                      ? { '--scale': Math.max(6, 140 / entry.word.name.length) + 'vw' }
                      : {}
                  }
                >
                  {entry.word.name}
                </span>
                {read && (revealed || st.settings.phonetic) && <span class="ipa">/{read}/</span>}
              </button>
              {revealed && <Definition word={entry.word} study />}
            </div>
          </div>
        </section>
      ) : (
        <Summary s={s} st={st} />
      )}
      <footer class="study-tools">
        {rating && (
          <div class="ratings" aria-label="回忆评分">
            {ratings.map(({ grade, label }, i) => (
              <button key={grade} onClick={() => flip(grade)}>
                {label}
                <small>{labels[i]}</small>
              </button>
            ))}
          </div>
        )}
        <div class="tool-row">
          <button
            class="icon"
            disabled={!canGoBack || busy.value}
            aria-label="上一个单词"
            title="上一个单词"
            aria-keyshortcuts="ArrowLeft"
            onClick={back}
          >
            <ArrowLeft />
          </button>
          {entry && (
            <>
              <button
                class="icon"
                aria-label="朗读单词"
                title="朗读单词"
                aria-keyshortcuts="S V"
                onClick={() => voice(entry.word.name)}
              >
                <Volume2 />
              </button>
              <button
                id="tap-help"
                class="tap-help"
                onClick={() => (rating ? (panel.value = 'help') : flip())}
              >
                {rating ? '选择评分' : revealed ? '下一个' : '点击查看释义'}
                {revealed && !rating && <ArrowRight size={16} />}
              </button>
              <button
                class="icon mark-control"
                aria-label={marked ? '移出模糊单词' : '加入模糊单词'}
                aria-pressed={!!marked}
                aria-keyshortcuts="M"
                onClick={() => toggleMark(entry, item)}
              >
                {marked ? <BookmarkCheck /> : <Bookmark />}
              </button>
            </>
          )}
          {!entry && (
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
      </footer>
      <div class="sr-only" role="status">
        {entry ? entry.word.name + (revealed ? '，' + entry.word.trans.join('。') : '') : '本组学习完成'}
      </div>
    </main>
  )
}
