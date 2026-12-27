import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import {
  ArrowLeft,
  BookOpen,
  Bookmark,
  ChartNoAxesColumn,
  CircleHelp,
  House,
  Menu,
  Moon,
  Sun,
  RotateCcw,
  Search,
  Settings,
} from 'lucide-preact'
import { back, configure, navigate, page, pages, panel, progress, tick } from '../store'
import { Brand, Dialog } from './shared'
import { motion } from './motion'
import type { Preferences } from '../data/model'
import { android } from '../platform/storage'

const routes = [
  { id: 'home', label: '首页', icon: House },
  { id: 'review', label: '复习', icon: RotateCcw },
  { id: 'books', label: '词书架', icon: BookOpen },
  { id: 'fuzzy', label: '模糊单词', icon: Bookmark },
  { id: 'stats', label: '学习统计', icon: ChartNoAxesColumn },
] as const

function Navigation({ mobile = false }: { mobile?: boolean }) {
  const current = page.value
  const marker = useRef<HTMLSpanElement>(null)
  const previous = useRef<HTMLElement | null>(null)
  useLayoutEffect(() => {
    if (mobile) return
    const active = marker.current
    const from = previous.current
    const to = active?.parentElement
    previous.current = to ?? null
    if (!active || !from || !to || motion() !== 'full' || !to.offsetWidth) return
    const dx = from.offsetLeft - to.offsetLeft + (from.offsetWidth - to.offsetWidth) / 2
    const animation = active.animate(
      [
        { transform: 'translateX(' + dx + 'px) scaleX(' + from.offsetWidth / to.offsetWidth + ')' },
        { transform: 'none' },
      ],
      { duration: 195, easing: 'cubic-bezier(.22,.8,.28,1)' },
    )
    return () => animation.cancel()
  }, [current, mobile])
  return (
    <nav class={mobile ? 'menu-list' : 'navbar desktop'} aria-label="主导航">
      {routes.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          class="nav-link"
          aria-current={current === id ? 'page' : undefined}
          onClick={() => navigate(id)}
        >
          {mobile && <Icon />}
          {mobile ? pages[id] : label}
          {!mobile && current === id && <span ref={marker} class="nav-marker" aria-hidden="true" />}
        </button>
      ))}
    </nav>
  )
}

function SceneSwitch() {
  const scene = progress.value.settings.scene
  const natural = period(new Date(tick.value).getHours())
  const night = (scene === 'auto' ? natural : scene) === 'night'
  const target = night ? 'day' : 'night'
  const followClock = night ? natural !== 'night' : natural === 'night'
  const title = night ? '切换到日间' : '切换到夜间'
  return (
    <button
      class="icon scene-switch"
      aria-label={title}
      title={title}
      onClick={() => configure({ scene: followClock ? 'auto' : target })}
    >
      {night ? <Sun size={20} /> : <Moon size={20} />}
    </button>
  )
}

export function openSearch() {
  if (page.peek() !== 'search') navigate('search')
  else document.querySelector<HTMLInputElement>('input[type=search]')?.focus()
}

export function Header() {
  const current = page.value
  const home = current === 'home'
  const from = history.state?.from

  return (
    <header class={'masthead width' + (home ? '' : ' inner-page')}>
      <Brand />
      {!home && (
        <div class="mobile mobile-heading">
          <button
            class="icon"
            aria-label={!from || from === 'home' ? '返回首页' : '返回上一页'}
            onClick={back}
          >
            <ArrowLeft size={20} />
          </button>
          <h1>{pages[current]}</h1>
        </div>
      )}
      <Navigation />
      <div class="mast-actions">
        <SceneSwitch />
        <button
          class={'icon search-link' + (current === 'search' ? ' desktop' : '')}
          aria-label="搜索单词"
          aria-keyshortcuts="Control+k Meta+k"
          title="搜索单词 (Ctrl K)"
          onClick={openSearch}
        >
          <Search />
          <span class="desktop">搜索单词</span>
        </button>
        <button
          class="icon desktop"
          aria-label="数据与设置"
          title="数据与设置"
          onClick={() => {
            panel.value = 'settings'
          }}
        >
          <Settings />
        </button>
        <button
          class="icon mobile"
          aria-label="导航菜单"
          aria-haspopup="dialog"
          onClick={() => {
            panel.value = 'menu'
          }}
        >
          <Menu />
        </button>
      </div>
    </header>
  )
}

export function Drawer() {
  return (
    <Dialog title="导航" drawer>
      <Navigation mobile />
      <div class="menu-list menu-more">
        <button onClick={() => navigate('search')}>
          <Search />
          搜索单词
        </button>
        <button
          onClick={() => {
            panel.value = 'settings'
          }}
        >
          <Settings />
          数据与设置
        </button>
        <button
          onClick={() => {
            panel.value = 'help'
          }}
        >
          <CircleHelp />
          背词操作
        </button>
      </div>
    </Dialog>
  )
}

export const scenes = {
  auto: '随时间',
  dawn: '晨雾青山',
  day: '晴山远黛',
  dusk: '暮色归舟',
  night: '月下松林',
}
export function period(hour: number) {
  return hour < 5 || hour >= 20 ? 'night' : hour < 10 ? 'dawn' : hour < 17 ? 'day' : 'dusk'
}
export function theme(prefs: Preferences, date: Date) {
  const scene = prefs.scene === 'auto' ? period(date.getHours()) : prefs.scene
  const root = document.documentElement
  if (root.dataset.scene !== scene) {
    root.dataset.scene = scene
    android?.setNight?.(scene === 'night')
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', getComputedStyle(root).getPropertyValue('--paper').trim())
  }
  root.dataset.motion = motion()
}

export function Scenery() {
  const selected = progress.value.settings.scene
  const artwork = selected === 'auto' ? period(new Date(tick.value).getHours()) : selected
  const [current, setCurrent] = useState(artwork)
  const previous = useRef<string>('')
  const layer = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (artwork === current) return
    const image = new Image()
    image.onload = () => {
      previous.current = motion() === 'full' ? current : ''
      setCurrent(artwork)
    }
    image.src = getComputedStyle(document.documentElement)
      .getPropertyValue('--art-' + artwork)
      .trim()
      .replace(/^url\(["']?|["']?\)$/g, '')
    return () => {
      image.onload = null
    }
  }, [artwork, current])
  return (
    <div class="painting" aria-hidden="true">
      {previous.current && (
        <div ref={layer} class={'panorama ' + previous.current} key={'old-' + previous.current} />
      )}
      <div
        class={'panorama live ' + current}
        key={current}
        onAnimationEnd={(event) => {
          if (event.target === event.currentTarget && layer.current) layer.current.hidden = true
        }}
      />
    </div>
  )
}
