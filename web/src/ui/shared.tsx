import { useLayoutEffect, useRef } from 'preact/hooks'
import type { ComponentChildren } from 'preact'
import { ArrowLeft, Bookmark, BookmarkCheck, Check, Undo2, Volume2, X } from 'lucide-preact'
import { books } from '../data/catalog'
import { wordId, type Entry } from '../data/model'
import { busy, mark, navigate, notice, panel, progress, undoNotice, voice } from '../store'
import { enter } from './motion'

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
    <header class={actions ? 'section-head' : 'section-head desktop'}>
      <h1 class="desktop">{children}</h1>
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
export function MarkButton({ entry, compact = false }: { entry: Entry; compact?: boolean }) {
  const marked = !!progress.value.fuzzy[wordId(entry.key, entry.word.name)]
  return (
    <button
      class={compact ? 'icon mark-icon' : 'mark-btn'}
      title={marked ? '已加入模糊单词' : '加入模糊单词'}
      disabled={marked}
      onClick={() => mark(entry)}
      aria-label={(marked ? '已加入模糊单词 ' : '加入模糊单词 ') + entry.word.name}
    >
      {marked ? <BookmarkCheck size={18} /> : <Bookmark size={18} />}
      {!compact && (marked ? '已加入' : '加入模糊单词')}
    </button>
  )
}
const coverMotifs = [
  // 0: 英语四级词汇 — 「四」阶基石 + 大字水印 4
  (
    <>
      <text x="184" y="132" text-anchor="end" class="motif-glyph">
        4
      </text>
      <rect x="74" y="148" width="126" height="62" rx="4" class="motif-back" />
      <rect x="104" y="128" width="96" height="82" rx="4" class="motif-back" />
      <rect x="134" y="108" width="66" height="102" rx="4" class="motif-front" />
      <rect x="164" y="88" width="36" height="122" rx="4" class="motif-front" />
      <path d="M74,148 H104 V128 H134 V108 H164 V88 H200" class="motif-line" fill="none" />
    </>
  ),
  // 1: 英语六级词汇 — 「六」边形晶体结构 + 水印 6
  (
    <>
      <text x="184" y="134" text-anchor="end" class="motif-glyph">
        6
      </text>
      <polygon points="146,56 184,78 184,122 146,144 108,122 108,78" class="motif-back" />
      <polygon points="146,74 170,88 170,116 146,130 122,116 122,88" class="motif-front" />
      <polygon points="146,56 184,78 184,122 146,144 108,122 108,78" class="motif-line" fill="none" />
      <path d="M146,56 V74 M184,78 L170,88 M184,122 L170,116 M146,144 V130 M108,122 L122,116 M108,78 L122,88" class="motif-line" fill="none" />
    </>
  ),
  // 2: 考研英语词汇 — 「研」字暗纹 + 登峰启明星
  (
    <>
      <text x="186" y="126" text-anchor="end" class="motif-glyph motif-cn">
        研
      </text>
      <path d="M150,42 L153,51 L162,54 L153,57 L150,66 L147,57 L138,54 L147,51 Z" class="motif-dot" />
      <path d="M24,210 L96,126 L132,158 L166,96 L200,136 L200,210 Z" class="motif-back" />
      <path d="M68,210 L126,150 L158,174 L184,132 L200,152 L200,210 Z" class="motif-front" />
      <path d="M62,166 L96,126 L132,158 L166,96 L200,136" class="motif-line" fill="none" />
    </>
  ),
  // 3: 英语专四词汇 — 「T4」+ 专业英语四线格与笔尖
  (
    <>
      <text x="186" y="114" text-anchor="end" class="motif-glyph motif-code">
        T4
      </text>
      <path d="M58,136 H200 M58,152 H200 M58,168 H200 M58,184 H200" class="motif-line" fill="none" />
      <path d="M168,54 L184,70 L138,116 L120,120 L124,102 Z" class="motif-front" />
      <path d="M168,54 L184,70 L138,116 L120,120 L124,102 Z" class="motif-line" fill="none" />
      <circle cx="144" cy="94" r="3" class="motif-dot" />
    </>
  ),
  // 4: 英语专八词汇 — 「8」双环 + 八芒罗盘星（博大词海）
  (
    <>
      <text x="184" y="132" text-anchor="end" class="motif-glyph">
        8
      </text>
      <circle cx="148" cy="100" r="40" class="motif-back" />
      <circle cx="148" cy="100" r="24" class="motif-front" />
      <circle cx="148" cy="100" r="40" class="motif-line" fill="none" />
      <path
        d="M148,48 V152 M96,100 H200 M112,64 L184,136 M184,64 L112,136"
        class="motif-line"
        fill="none"
      />
      <circle cx="148" cy="100" r="4" class="motif-dot" />
    </>
  ),
  // 5: 新东方六级词汇（乱序版）— 「东方旭日」+ 交错乱序卡片轨
  (
    <>
      <circle cx="164" cy="54" r="24" class="motif-orb" />
      <path d="M126,54 H200" class="motif-line" fill="none" />
      <rect x="86" y="96" width="54" height="22" rx="5" transform="rotate(-11 113 107)" class="motif-back" />
      <rect x="128" y="114" width="60" height="24" rx="5" transform="rotate(8 158 126)" class="motif-front" />
      <rect x="104" y="144" width="62" height="22" rx="5" transform="rotate(-6 135 155)" class="motif-back" />
      <path d="M90,114 C122,94 148,136 184,116" class="motif-line" fill="none" />
      <path d="M104,158 C134,142 158,166 190,148" class="motif-line" fill="none" />
    </>
  ),
  // 6: 考研英语红宝书 — 典藏「宝」石切面 + 红宝书双线内框
  (
    <>
      <rect x="20" y="12" width="168" height="186" rx="8" class="motif-frame" fill="none" />
      <text x="176" y="124" text-anchor="end" class="motif-glyph motif-cn">
        宝
      </text>
      <polygon points="146,56 174,78 146,126 118,78" class="motif-back" />
      <polygon points="146,56 174,78 146,84 118,78" class="motif-front" />
      <polygon points="146,56 174,78 146,126 118,78" class="motif-line" fill="none" />
      <path d="M118,78 H174 M146,56 V126 M132,78 L146,56 L160,78" class="motif-line" fill="none" />
    </>
  ),
]

export function Cover({ book }: { book: number }) {
  const info = books[book]
  return (
    <span class="cover" data-book={book}>
      <svg class="cover-art" viewBox="0 0 200 210" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
        {coverMotifs[book % coverMotifs.length]}
      </svg>
      <span class="cover-top">
        <small class="cover-edition">{info.edition}</small>
        <small class="cover-count">{info.total.toLocaleString()}</small>
      </span>
      <span class="cover-bottom">
        <span class="cover-title">{info.title}</span>
        <span class="cover-foot">
          <span class="cover-mark" aria-hidden="true" />
          <small class="cover-level">{info.level}</small>
        </span>
      </span>
    </span>
  )
}
export function Toast() {
  const info = notice.value
  return (
    <div class={'toast' + (info ? ' visible' : '')} role="status">
      {info && (
        <>
          {(info.undo || info.undone) && (
            <span
              key={info.expires}
              class={'toast-mark' + (info.sparkle ? ' sparkle' : '')}
              aria-hidden="true"
            >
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
  wide = false,
  onBack,
}: Content & { title: string; drawer?: boolean; wide?: boolean; onBack?: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const close = () => {
    if (!busy.peek()) panel.value = null
  }
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    if (!drawer) enter(dialog, 10)
    return () => dialog.close()
  }, [])
  return (
    <dialog
      class={drawer ? 'drawer' : wide ? 'panel panel-wide' : 'panel'}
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
        <div class="panel-title-wrap">
          {onBack && (
            <button class="icon panel-back" aria-label="返回设置" onClick={onBack}>
              <ArrowLeft size={18} />
            </button>
          )}
          <h2>{title}</h2>
        </div>
        <button class="icon" aria-label="关闭弹窗" onClick={close}>
          <X />
        </button>
      </header>
      {children}
      <Toast />
    </dialog>
  )
}
