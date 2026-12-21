import './platform/compat'
import { render } from 'preact'
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks'
import { busy, initialize, navigate, page, panel, progress, storageWarning, tick } from './store'
import { enter, touchFeedback } from './ui/motion'
import { Header, theme } from './ui/layout'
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

function App() {
  const current = page.value
  const Route = routes[current]
  const st = progress.value
  const date = new Date(tick.value)
  const main = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    theme(st.settings, date)
  }, [st.settings.scene, st.settings.motion, date.getHours()])
  useLayoutEffect(() => {
    if (current !== 'study') enter(main.current)
  }, [current])
  useEffect(() => {
    if (current === 'study') return
    const next = Object.values(st.due).reduce(
      (time, d) => (d.at > +date ? Math.min(time, d.at) : time),
      +date + 60000,
    )
    const timer = setTimeout(
      () => {
        tick.value = Date.now()
      },
      Math.max(100, next - Date.now() + 10),
    )
    return () => clearTimeout(timer)
  }, [current, st.revision, +date])
  useLayoutEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (panel.peek() || page.peek() === 'study' || e.repeat || busy.peek()) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        navigate('search')
        return
      }
      if ((e.target as Element)?.closest('button,summary,a,input,select,textarea')) return
      if (page.peek() === 'home' && e.key === ' ') {
        e.preventDefault()
        document.querySelector<HTMLButtonElement>('.launch')?.click()
      }
    }
    document.addEventListener('keydown', shortcut)
    document.addEventListener('pointerdown', touchFeedback)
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
      tick.value = +now
    }
    preference.addEventListener('change', refresh)
    return () => {
      document.removeEventListener('keydown', shortcut)
      document.removeEventListener('pointerdown', touchFeedback)
      viewport?.removeEventListener('resize', syncZoom)
      preference.removeEventListener('change', refresh)
    }
  }, [])
  return (
    <>
      {current !== 'study' && <Header />}
      {storageWarning.value && (
        <p class="warning" role="alert">
          {storageWarning.value}
        </p>
      )}
      <div ref={main} class="page" key={current}>
        <Route />
      </div>
      <Panels />
      {!panel.value && <Toast />}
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
