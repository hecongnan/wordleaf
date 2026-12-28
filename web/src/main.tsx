import './platform/compat'
import { render } from 'preact'
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks'
import {
  back,
  busy,
  initialize,
  page,
  panel,
  progress,
  refreshTime,
  storageWarning,
  tick,
} from './store'
import { enter } from './ui/motion'
import { Header, openSearch, theme } from './ui/layout'
import { Toast } from './ui/shared'
import { Home } from './pages/Home'
import { Study } from './pages/Study'
import { Books } from './pages/Books'
import { Search } from './pages/Search'
import { Fuzzy } from './pages/Fuzzy'
import { Review, Stats } from './pages/Progress'
import { Panels } from './ui/Panels'
import './styles/base.css'
import './styles/home.css'
import './styles/study.css'
import './styles/pages.css'
import './styles/panels.css'

const routes = {
  home: Home,
  study: Study,
  books: Books,
  review: Review,
  stats: Stats,
  search: Search,
  fuzzy: Fuzzy,
}

// Keep clock, theme and modal subscriptions outside the route tree. Opening a
// dialog shouldn't rebuild the list behind it, or re-run the review planner.
function Clock() {
  const current = page.value
  const st = progress.value
  const date = new Date(tick.value)
  useLayoutEffect(() => {
    theme(st.settings, date)
  }, [st.settings.scene, st.settings.motion, date.getHours()])
  useEffect(() => {
    if (current === 'study') return
    const midnight = new Date(date).setHours(24, 0, 0, 0)
    const next = Object.values(st.due).reduce(
      (time, d) => (d.at > +date ? Math.min(time, d.at) : time),
      Math.min(midnight, +date + 60000),
    )
    const timer = setTimeout(refreshTime, Math.max(10, next - Date.now() + 10))
    return () => clearTimeout(timer)
  }, [current, st.revision, +date])
  return null
}

function Overlays() {
  return panel.value ? <Panels /> : <Toast />
}

function App() {
  const current = page.value
  const Route = routes[current]
  const main = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    window.scrollTo(0, history.state?.scrollY ?? 0)
    if (current !== 'study') enter(main.current)
  }, [current])
  useLayoutEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (panel.peek() || page.peek() === 'study' || e.repeat || busy.peek()) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        openSearch()
        return
      }
      if (e.key === 'Escape' && !e.defaultPrevented) {
        back()
        return
      }
      if ((e.target as Element)?.closest('button,summary,a,input,select,textarea')) return
      if (page.peek() === 'home' && e.key === ' ') {
        e.preventDefault()
        document.querySelector<HTMLButtonElement>('.launch')?.click()
      }
    }
    document.addEventListener('keydown', shortcut)
    const viewport = window.visualViewport
    const syncZoom = () => {
      document.documentElement.toggleAttribute('data-zoomed', (viewport?.scale ?? 1) > 1.01)
    }
    viewport?.addEventListener('resize', syncZoom)
    syncZoom()
    const preference = matchMedia('(prefers-reduced-motion: reduce)')
    const refresh = () => {
      const now = new Date()
      theme(progress.peek().settings, now)
      refreshTime()
    }
    preference.addEventListener('change', refresh)
    return () => {
      document.removeEventListener('keydown', shortcut)
      viewport?.removeEventListener('resize', syncZoom)
      preference.removeEventListener('change', refresh)
    }
  }, [])
  const immersive = current === 'study'
  return (
    <>
      <Clock />
      <div class={'app-shell' + (immersive ? ' immersive' : '')}>
        {!immersive && <Header />}
        <div class="app-main">
          {storageWarning.value && (
            <p class="warning" role="alert">
              {storageWarning.value}
            </p>
          )}
          <div ref={main} class="page" key={current}>
            <Route />
          </div>
        </div>
      </div>
      <Overlays />
    </>
  )
}

const root = document.getElementById('app')!
initialize()
  .then(() => render(<App />, root))
  .catch((error) => {
    console.error(error)
    render(
      <main class="content">
        <h1>词叶启动失败</h1>
        <p>请使用最新浏览器或更新 Android System WebView。</p>
        <button class="primary" onClick={() => location.reload()}>
          重新打开
        </button>
      </main>,
      root,
    )
  })
