import { useLayoutEffect, useRef } from 'preact/hooks'
import { ArrowLeft, ArrowRight, ArrowUpRight, Check } from 'lucide-preact'
import { books } from '../data/catalog'
import { useViewState } from '../ui/viewState'
import { bookActionLabel } from '../learning/session'
import { busy, chooseBook, panel, progress, tick } from '../store'
import { canSwipe, claimSwipe } from '../ui/gestures'
import { Cover, Dialog, Heading } from '../ui/shared'

const categories = ['全部', '四六级', '考研', '专四专八']
const group = (id: number) => [1, 1, 2, 3, 3, 1, 2][id]
const catalogue = books.map((_, id) => id)

function Volume({ id, shelf }: { id: number; shelf: readonly number[] }) {
  const st = progress.value
  const book = books[id]
  const count = st.cursor[id] || 0
  const current = st.chosen && st.selected === id
  return (
    <article class={'volume' + (current ? ' is-current' : '')}>
      <button
        class="volume-object"
        aria-haspopup="dialog"
        onClick={() => {
          panel.value = { book: id, shelf }
        }}
      >
        <span class="endpaper">
          <b>{book.name}</b>
          <span class="endpaper-desc">{book.description}</span>
          <span class="inside-action">
            {bookActionLabel(st, id, new Date(tick.value))}
            <ArrowUpRight size={14} />
          </span>
          <progress value={count} max={book.total} aria-label="学习进度" />
        </span>
        <Cover book={id} />
        <span class="sr-only">已学 {count} 词，查看详情</span>
      </button>
      <div class="shelf-caption">
        <div class="shelf-meta">
          {current && (
            <span class="current-tag">
              <Check size={12} />
              当前
            </span>
          )}
          <small>
            {count || current ? count.toLocaleString() + ' / ' : '未开始 · '}
            {book.total.toLocaleString()}&nbsp;词
          </small>
        </div>
        <progress value={count} max={book.total} aria-hidden="true" />
      </div>
    </article>
  )
}

export function Books() {
  const [filter, setFilter] = useViewState('filter', 0)
  const current = progress.value.selected
  const shelf = [current, ...catalogue.filter((id) => id !== current)].filter(
    (id) => !filter || group(id) === filter,
  )
  return (
    <main class="content library">
      <Heading>词书架</Heading>
      <div class="segments" aria-label="词书分类">
        {categories.map((name, i) => (
          <button key={name} aria-pressed={filter === i} onClick={() => setFilter(i)}>
            {name}
          </button>
        ))}
      </div>
      <section class="shelves">
        {shelf.map((id) => (
          <Volume id={id} key={id} shelf={shelf} />
        ))}
      </section>
      <button
        class="quiet"
        onClick={() => {
          panel.value = 'about'
        }}
      >
        词库与例句来源 <ArrowUpRight size={16} />
      </button>
    </main>
  )
}

export function BookInfo({ id, shelf = catalogue }: { id: number; shelf?: readonly number[] }) {
  const info = books[id]
  const count = progress.value.cursor[id] || 0
  const origin = useRef<{ x: number; y: number } | null>(null)
  function move(offset: number) {
    const index = (shelf.indexOf(id) + offset + shelf.length) % shelf.length
    panel.value = { book: shelf[index], shelf }
  }
  useLayoutEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.altKey || e.ctrlKey || e.metaKey || busy.peek()) return
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        move(e.key === 'ArrowLeft' ? -1 : 1)
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [id, shelf])
  return (
    <Dialog title="词书详情">
      <div
        class="book-info"
        onPointerDown={(e) => {
          origin.current = canSwipe(e) && !busy.peek() ? { x: e.clientX, y: e.clientY } : null
        }}
        onTouchMove={(e) => claimSwipe(e, origin.current)}
        onPointerCancel={() => {
          origin.current = null
        }}
        onPointerUp={(e) => {
          if (!origin.current || !e.isPrimary) return
          const dx = e.clientX - origin.current.x
          if (Math.abs(dx) > 52 && Math.abs(dx) > Math.abs(e.clientY - origin.current.y) * 1.6)
            move(dx > 0 ? -1 : 1)
          origin.current = null
        }}
      >
        <div class="line">
          <button class="icon" aria-label="上一本" disabled={busy.value} onClick={() => move(-1)}>
            <ArrowLeft />
          </button>
          <div key={id} class="bound">
            <Cover book={id} />
          </div>
          <button class="icon" aria-label="下一本" disabled={busy.value} onClick={() => move(1)}>
            <ArrowRight />
          </button>
        </div>
        <h3 aria-live="polite">{info.name}</h3>
        <p>{info.description}</p>
        <div class="book-info-progress">
          <progress value={count} max={info.total} aria-hidden="true" />
          <small>
            已学 {count.toLocaleString()} / {info.total.toLocaleString()} 词
          </small>
        </div>
      </div>
      <button class="primary wide" data-act="learn" disabled={busy.value} onClick={() => chooseBook(id)}>
        {bookActionLabel(progress.value, id, new Date(tick.value))} <ArrowRight size={18} />
      </button>
    </Dialog>
  )
}
