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

const navGroups = [
  {
    title: '学习',
    items: [
      { id: 'home', label: '首页', icon: House },
      { id: 'review', label: '复习', icon: RotateCcw },
    ],
  },
  {
    title: '词库与记录',
    items: [
      { id: 'books', label: '词书架', icon: BookOpen },
      { id: 'fuzzy', label: '模糊单词', icon: Bookmark },
      { id: 'stats', label: '学习统计', icon: ChartNoAxesColumn },
    ],
  },
] as const

function NavGroups({ mobile = false }: { mobile?: boolean }) {
  const current = page.value
  return (
    <nav class={mobile ? 'sidebar-nav' : 'sidebar-nav'} aria-label="主导航">
      {navGroups.map((group) => (
        <div key={group.title} class={mobile ? 'menu-list' : 'nav-group'}>
          <span class="nav-group-label">{group.title}</span>
          {group.items.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              class={mobile ? undefined : 'nav-link'}
              aria-current={current === id ? 'page' : undefined}
              onClick={() => navigate(id)}
            >
              <Icon />
              <span>{mobile ? pages[id] : label}</span>
            </button>
          ))}
        </div>
      ))}
    </nav>
  )
}

function SceneSwitch({ labeled = false }: { labeled?: boolean }) {
  const scene = progress.value.settings.scene
  const natural = period(new Date(tick.value).getHours())
  const night = (scene === 'auto' ? natural : scene) === 'night'
  const target = night ? 'day' : 'night'
  const followClock = night ? natural !== 'night' : natural === 'night'
  const title = night ? '切换到日间' : '切换到夜间'
  return (
    <button
      class={labeled ? 'nav-link scene-switch' : 'icon scene-switch'}
      aria-label={labeled ? undefined : title}
      title={title}
      onClick={() => configure({ scene: followClock ? 'auto' : target })}
    >
      {night ? <Sun size={labeled ? 18 : 20} /> : <Moon size={labeled ? 18 : 20} />}
      {labeled && <span>{title}</span>}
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
    <>
      {/* Desktop minimalist grouped left sidebar */}
      <aside class="sidebar desktop" aria-label="侧边导航">
        <div class="sidebar-top">
          <Brand />
        </div>
        <button
          class="sidebar-search"
          aria-keyshortcuts="Control+k Meta+k"
          title="搜索单词 (Ctrl K)"
          onClick={openSearch}
        >
          <Search />
          <span>搜索单词</span>
          <kbd aria-hidden="true">Ctrl K</kbd>
        </button>
        <NavGroups />
        <div class="sidebar-foot">
          <SceneSwitch labeled />
          <button
            class="nav-link"
            aria-label="数据与设置"
            title="数据与设置"
            onClick={() => {
              panel.value = 'settings'
            }}
          >
            <Settings />
            <span>数据与设置</span>
          </button>
        </div>
      </aside>

      {/* Mobile compact top bar */}
      <header class={'masthead mobile' + (home ? ' is-home' : ' inner-page')}>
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
        <div class="mast-actions">
          <SceneSwitch />
          {current !== 'search' && (
            <button
              class="icon search-link"
              aria-label="搜索单词"
              aria-keyshortcuts="Control+k Meta+k"
              title="搜索单词 (Ctrl K)"
              onClick={openSearch}
            >
              <Search size={20} />
            </button>
          )}
          <button
            class="icon mobile"
            aria-label="导航菜单"
            aria-haspopup="dialog"
            onClick={() => {
              panel.value = 'menu'
            }}
          >
            <Menu size={20} />
          </button>
        </div>
      </header>
    </>
  )
}

export function Drawer() {
  return (
    <Dialog title="导航" drawer>
      <NavGroups mobile />
      <div class="menu-list menu-more">
        <span class="nav-group-label">其他</span>
        <button onClick={() => navigate('search')}>
          <Search />
          <span>搜索单词</span>
        </button>
        <button
          onClick={() => {
            panel.value = 'settings'
          }}
        >
          <Settings />
          <span>数据与设置</span>
        </button>
        <button
          onClick={() => {
            panel.value = 'help'
          }}
        >
          <CircleHelp />
          <span>背词操作</span>
        </button>
      </div>
    </Dialog>
  )
}

export const scenes = {
  auto: '随时间',
  dawn: '晨雾微蓝',
  day: '素白晴明',
  dusk: '暖石薄暮',
  night: '静夜深灰',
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
  const current = selected === 'auto' ? period(new Date(tick.value).getHours()) : selected
  return (
    <div class="painting" aria-hidden="true">
      <div class={'panorama live ' + current}>
        <div class="atmo-orb" />
        <svg class="mist-ridges" viewBox="0 0 1200 280" preserveAspectRatio="none">
          <defs>
            <linearGradient id="wl-ridge-far" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--atmo-ridge-1)" />
              <stop offset="100%" stopColor="transparent" />
            </linearGradient>
            <linearGradient id="wl-ridge-mid" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--atmo-ridge-2)" />
              <stop offset="92%" stopColor="transparent" />
            </linearGradient>
            <linearGradient id="wl-ridge-near" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--atmo-ridge-3)" />
              <stop offset="100%" stopColor="transparent" />
            </linearGradient>
          </defs>
          <path
            class="ridge-far"
            fill="url(#wl-ridge-far)"
            d="M0,185 C160,126 320,152 490,104 C665,54 815,116 995,68 C1085,44 1152,62 1200,76 L1200,280 L0,280 Z"
          />
          <path
            class="ridge-contour"
            fill="none"
            d="M420,122 C600,66 765,118 965,72 C1065,49 1140,62 1200,76"
          />
          <path
            class="ridge-mid"
            fill="url(#wl-ridge-mid)"
            d="M0,214 C195,168 380,204 590,154 C795,105 975,162 1200,118 L1200,280 L0,280 Z"
          />
          <path
            class="ridge-near"
            fill="url(#wl-ridge-near)"
            d="M0,242 C240,210 470,236 730,198 C935,168 1085,204 1200,184 L1200,280 L0,280 Z"
          />
        </svg>
        <div class="atmo-veil" />
      </div>
    </div>
  )
}
