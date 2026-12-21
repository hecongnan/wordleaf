import { useLayoutEffect, useRef } from 'preact/hooks'
import type { ComponentChildren } from 'preact'
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Check,
  ChevronRight,
  Undo2,
  Volume2,
  X,
} from 'lucide-preact'
import { books } from '../data/catalog'
import { wordId, type Entry } from '../data/model'
import { busy, mark, navigate, notice, panel, progress, undoNotice, voice } from '../store'
import { enter, leaves } from './motion'

type Content = { children: ComponentChildren }
export function Brand() {
  return (
    <button class="brand" onClick={() => navigate('home')}>
      <svg viewBox="0 0 44 44" aria-hidden="true" class="brand-glyph">
        <path d="M5 35C2 19 16 6 41 3c-2 24-12 37-32 34 5-10 13-17 21-23C18 20 10 26 5 35Z" />
        <path d="M4 26C-1 16 3 10 11 5c1 3 2 5 2 7-4 4-7 8-9 14Z" opacity=".58" />
      </svg>
      <span>词叶</span>
      <span lang="en">Wordleaf</span>
      <span class="sr-only">首页</span>
    </button>
  )
}
export function Heading({ children, actions }: Content & { actions?: ComponentChildren }) {
  return (
    <header class="section-head">
      <button class="icon mobile" aria-label="返回首页" onClick={() => navigate('home')}>
        <ArrowLeft />
      </button>
      <h1>{children}</h1>
      {actions}
    </header>
  )
}
export function Empty({ title, children }: Content & { title: string }) {
  return (
    <section class="empty">
      <div class="mist-stamp" aria-hidden="true" />
      <h2>{title}</h2>
      {children}
    </section>
  )
}
export function Sound({ text, accent }: { text: string; accent?: 'GB' | 'US' }) {
  return (
    <button class="icon sound" aria-label={'朗读 ' + text} onClick={() => voice(text, accent)}>
      <Volume2 size={20} />
    </button>
  )
}
export function MarkButton({ entry }: { entry: Entry }) {
  const marked = !!progress.value.fuzzy[wordId(entry.key, entry.word.name)]
  return (
    <button
      class="mark-btn"
      disabled={marked}
      onClick={() => mark(entry)}
      aria-label={(marked ? '已加入模糊单词 ' : '加入模糊单词 ') + entry.word.name}
    >
      {marked ? <BookmarkCheck size={18} /> : <Bookmark size={18} />}
      {marked ? '已加入' : '加入模糊单词'}
    </button>
  )
}
export function Cover({ book }: { book: number }) {
  const info = books[book]
  return (
    <span
      class="cover"
      style={{
        backgroundPosition: ((book % 4) * 100) / 3 + '% ' + (book < 4 ? 0 : 100) + '%',
        color: info.ink,
      }}
    >
      <span>{info.title}</span>
      <small>{info.edition}</small>
    </span>
  )
}
export function More({ children, onClick }: Content & { onClick: () => void }) {
  return (
    <button class="more" onClick={onClick}>
      {children}
      <ChevronRight size={16} />
    </button>
  )
}
export function Toast() {
  const info = notice.value
  const host = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    if (info?.undo || info?.undone) leaves(host.current, info.undone ? 'scatter' : 'collect')
  }, [info])
  return (
    <div class={'toast' + (info ? ' visible' : '')} role="status">
      {info && (
        <>
          {(info.undo || info.undone) && (
            <span key={info.expires} ref={host} class="toast-mark" aria-hidden="true">
              {info.undone ? <Undo2 size={17} /> : <Check size={17} />}
            </span>
          )}
          <span>{info.message}</span>
          {info.undo && <button onClick={undoNotice}>撤销</button>}
        </>
      )}
    </div>
  )
}
export function Dialog({
  children,
  title,
  drawer = false,
}: Content & { title: string; drawer?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  const close = () => {
    if (!busy.peek()) panel.value = null
  }
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    if (!drawer) enter(dialog, 18)
    return () => dialog.close()
  }, [])
  return (
    <dialog
      class={drawer ? 'drawer' : 'panel'}
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target !== ref.current) return
        const box = ref.current!.getBoundingClientRect()
        if (
          e.clientX < box.left ||
          e.clientX > box.right ||
          e.clientY < box.top ||
          e.clientY > box.bottom
        )
          close()
      }}
    >
      <header class="panel-head">
        <h2>{title}</h2>
        <button class="icon" aria-label="关闭弹窗" onClick={close}>
          <X />
        </button>
      </header>
      {children}
      <Toast />
    </dialog>
  )
}
