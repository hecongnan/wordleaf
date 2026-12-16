import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { ArrowLeft, ArrowRight, ArrowUpRight, Check } from 'lucide-preact'
import { books } from '../data/catalog'
import { busy, chooseBook, panel, progress } from '../store'
import { Cover, Dialog, Heading } from '../ui/shared'

const categories = ['全部', '四六级', '考研', '专四专八']
const group = (id: number) => [1, 1, 2, 3, 3, 1, 2][id]

function Volume({ id }: { id: number }) {
  const st = progress.value
  const book = books[id]
  const count = st.cursor[id] || 0
  const current = st.chosen && st.selected === id
  return (
    <article class="volume">
      <button
        class="volume-object"
        aria-haspopup="dialog"
        onClick={() => {
          panel.value = { book: id }
        }}
      >
        <span class="endpaper">
          <b>{book.name}</b>
          <span>{book.description}</span>
          <span class="inside-action">
            {count === book.total ? '重新学习' : count ? '继续学习' : '开始学习'}
            <ArrowUpRight size={14} />
          </span>
          <progress value={count} max={book.total} aria-label="学习进度" />
        </span>
        {current && <span class="ribbon" style={{ right: 10 + (64 * count) / book.total + '%' }} />}
        <Cover book={id} />
        <span class="sr-only">已学 {count} 词，查看详情</span>
      </button>
      <div class="shelf-line" />
      <span class="shelf-caption">
        {current && (
          <span>
            <Check size={15} />
            当前
          </span>
        )}
        {count.toLocaleString()} / {book.total.toLocaleString()} 词
      </span>
    </article>
  )
}

export function Books() {
  const [filter, setFilter] = useState(0)
  const current = progress.value.selected
  const order = [current, ...books.map((_, i) => i).filter((i) => i !== current)]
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
        {order
          .filter((i) => !filter || group(i) === filter)
          .map((i) => (
            <Volume id={i} key={i} />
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

export function BookInfo({ id }: { id: number }) {
  const info = books[id]
  const count = progress.value.cursor[id] || 0
  const origin = useRef<{ x: number; y: number } | null>(null)
  function move(offset: number) {
    panel.value = { book: (id + offset + books.length) % books.length }
  }
  useLayoutEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === 'ArrowLeft') move(-1)
      if (e.key === 'ArrowRight') move(1)
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [id])
  return (
    <Dialog title="词书详情">
      <div
        class="book-info"
        onPointerDown={(e) => {
          origin.current = { x: e.clientX, y: e.clientY }
        }}
        onPointerCancel={() => {
          origin.current = null
        }}
        onPointerUp={(e) => {
          if (!origin.current) return
          const dx = e.clientX - origin.current.x
          if (Math.abs(dx) > 52 && Math.abs(dx) > Math.abs(e.clientY - origin.current.y) * 1.6)
            move(dx > 0 ? -1 : 1)
          origin.current = null
        }}
      >
        <div class="line">
          <button class="icon" aria-label="上一本" onClick={() => move(-1)}>
            <ArrowLeft />
          </button>
          <div key={id} class="bound">
            <Cover book={id} />
          </div>
          <button class="icon" aria-label="下一本" onClick={() => move(1)}>
            <ArrowRight />
          </button>
        </div>
        <h3 aria-live="polite">{info.name}</h3>
        <p>{info.description}</p>
        <small>
          已学 {count.toLocaleString()} / {info.total.toLocaleString()} 词
        </small>
      </div>
      <button class="primary wide" data-act="learn" disabled={busy.value} onClick={() => chooseBook(id)}>
        {count === info.total ? '重新学习' : count ? '继续学习' : '开始学习'} <ArrowRight size={18} />
      </button>
    </Dialog>
  )
}
